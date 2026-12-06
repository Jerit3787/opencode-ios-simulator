//! Describe/tap/type orchestration over a capture source and an input backend.
//!
//! The action path never uses a ref as a cached coordinate: every ref is
//! resolved against a fresh capture, the fresh node's activation point is used,
//! and a successful action installs a replacement snapshot.

use std::thread::sleep;
use std::time::{Duration, Instant};

use serde_json::{Value, json};
use sim_protocol::geometry::Point;

use crate::display::DisplayContext;
use crate::error::AxError;
use crate::input::InputBackend;
use crate::model::AxTree;
use crate::snapshot::{SnapshotStore, find_target};
use crate::typing::{text_to_events, validate_text_size};

/// A replacement capture is a UI hint, not an operation that may block for
/// minutes. A cold app launch can make one capture take several seconds; cap
/// the whole settle loop so a tap/type request returns promptly even when the
/// guest never produces a stable screen.
const REPLACEMENT_BUDGET: Duration = Duration::from_secs(15);

pub trait CaptureSource {
    fn capture(&mut self) -> Result<(AxTree, DisplayContext), AxError>;
}

pub struct Session<S: CaptureSource, I: InputBackend> {
    source: S,
    input: I,
    store: SnapshotStore,
}

impl<S: CaptureSource, I: InputBackend> Session<S, I> {
    pub fn new(source: S, input: I) -> Self {
        Self {
            source,
            input,
            store: SnapshotStore::new(),
        }
    }

    pub fn store(&self) -> &SnapshotStore {
        &self.store
    }

    /// Persist the current snapshot so a later one-shot `tap --ref` process can
    /// validate it against a fresh capture instead of tapping a cached point.
    pub fn enable_persistence(&mut self, udid: &str) -> Result<(), AxError> {
        self.store.enable_persistence(udid)
    }

    pub fn source(&self) -> &S {
        &self.source
    }

    pub fn capture_now(&mut self) -> Result<(AxTree, DisplayContext), AxError> {
        self.source.capture()
    }

    pub fn describe(
        &mut self,
        mode: &str,
        since_hash: Option<&str>,
        expected_pid: Option<i32>,
        row_offset: Option<usize>,
        row_limit: Option<usize>,
    ) -> Result<Value, AxError> {
        if mode != "agent" && mode != "tree" {
            return Err(AxError::protocol(format!(
                "describe mode must be agent or tree, not {mode:?}"
            )));
        }

        if let (Some(since_hash), Some(current)) = (since_hash, self.store.current())
            && current.screen_hash == since_hash
            && !current.is_expired(Instant::now())
        {
            return Ok(json!({
                "unchanged": true,
                "snapshotID": &current.id,
                "expiresInSeconds": current.remaining_seconds(Instant::now()),
                "screenHash": &current.screen_hash,
                "snapshotStatus": "fresh",
            }));
        }

        let (tree, display) = self.source.capture()?;
        if let Some(expected_pid) = expected_pid
            && tree.pid != expected_pid
        {
            let capture = {
                let snapshot = self.store.install(tree, display);
                snapshot.capture(Instant::now(), None)
            };
            return Err(AxError::observation_failed(format!(
                "the frontmost PID is {}, not the expected {expected_pid}",
                capture["pid"]
            ))
            .capture(capture));
        }

        let (snapshot_id, screen_hash, capture, tree_json, count, truncated) = {
            let snapshot = self.store.install(tree, display);
            let capture = snapshot.capture(Instant::now(), None);
            let tree_json = snapshot.tree_json_for_capture();
            (
                snapshot.id.clone(),
                snapshot.screen_hash.clone(),
                capture,
                tree_json,
                snapshot.nodes.len(),
                snapshot.truncated,
            )
        };

        if mode == "tree" {
            return Ok(json!({
                "tree": tree_json,
                "count": count,
                "truncated": truncated,
                "snapshotID": snapshot_id,
                "screenHash": screen_hash,
                "snapshotStatus": "fresh",
                "capture": capture,
            }));
        }

        let (capture, snapshot_status, next_row_offset) =
            page_capture(capture, row_offset, row_limit);
        Ok(json!({
            "capture": capture,
            "snapshotStatus": snapshot_status,
            "nextRowOffset": next_row_offset,
        }))
    }

    /// Tap a ref from a named snapshot. The ref must still resolve to the same
    /// control in a fresh capture, otherwise nothing is sent.
    pub fn tap_ref(
        &mut self,
        snapshot_id: &str,
        reference: &str,
        hold: Option<f64>,
    ) -> Result<Value, AxError> {
        let index = crate::refs::parse_ref(reference).ok_or_else(|| {
            AxError::target_missing(format!("{reference:?} isn't a valid eN ref"))
        })?;
        let (signature, old_pid, old_hash) = {
            let snapshot = self.store.resolve(snapshot_id, Instant::now())?;
            let signature = snapshot.signature(index).ok_or_else(|| {
                AxError::target_missing(format!("{reference} isn't present in this snapshot"))
            })?;
            (signature, snapshot.pid, snapshot.screen_hash.clone())
        };

        let (tree, display) = self.source.capture()?;
        let fresh_pid = tree.pid;
        let fresh_hash = tree.screen_hash();
        let (fresh_capture, fresh_nodes) = {
            let snapshot = self.store.install(tree, display.clone());
            (
                snapshot.capture(Instant::now(), None),
                snapshot.nodes.clone(),
            )
        };

        if fresh_pid != old_pid || fresh_hash != old_hash {
            return Err(AxError::screen_changed(
                "The screen changed after this snapshot was taken, so nothing was sent.",
            )
            .capture(fresh_capture));
        }

        let Some(fresh_index) = find_target(&fresh_nodes, &signature) else {
            return Err(AxError::screen_changed(
                "The target changed after this snapshot was taken, so nothing was sent.",
            )
            .capture(fresh_capture));
        };
        let node = &fresh_nodes[fresh_index];
        if !node.is_visible() || !node.enabled {
            return Err(AxError::target_missing(format!(
                "{reference} is no longer visible and enabled."
            ))
            .capture(fresh_capture));
        }
        let point = display.clamp_point(node.activation);
        if !point.is_finite() {
            return Err(
                AxError::target_covered("The target's activation point isn't finite.")
                    .capture(fresh_capture),
            );
        }

        if let Err(error) = self.input.tap(point, hold) {
            return Err(error.capture(fresh_capture));
        }

        let replacement = self.replacement_capture(Some("tap"), 250);
        Ok(json!({
            "action": "tap",
            "ref": reference,
            "point": {"x": point.x, "y": point.y},
            "sentInput": true,
            "snapshotStatus": if replacement.stable { "fresh" } else { "stale" },
            "capture": replacement.capture,
        }))
    }

    /// Exact label/id tap over a fresh capture. Ambiguity and missing targets
    /// are user errors and never fall back to a cached coordinate.
    pub fn tap_selector(
        &mut self,
        selector: &crate::selector::TargetSelector,
        hold: Option<f64>,
    ) -> Result<Value, AxError> {
        if selector.is_empty() || (selector.label.is_none() && selector.identifier.is_none()) {
            return Err(AxError::protocol(
                "tap needs --label or --id (a type alone isn't a selector)",
            ));
        }
        let (tree, display) = self.source.capture()?;
        let (fresh_capture, fresh_nodes) = {
            let snapshot = self.store.install(tree, display.clone());
            (
                snapshot.capture(Instant::now(), None),
                snapshot.nodes.clone(),
            )
        };
        let index = crate::selector::select(&fresh_nodes, selector)
            .map_err(|error| error.capture(fresh_capture.clone()))?;
        let node = &fresh_nodes[index];
        let point = display.clamp_point(node.activation);
        if !point.is_finite() {
            return Err(
                AxError::target_covered("The target's activation point isn't finite.")
                    .capture(fresh_capture),
            );
        }
        if let Err(error) = self.input.tap(point, hold) {
            return Err(error.capture(fresh_capture));
        }
        let replacement = self.replacement_capture(Some("tap"), 250);
        Ok(json!({
            "action": "tap",
            "ref": crate::refs::ref_for(index),
            "point": {"x": point.x, "y": point.y},
            "sentInput": true,
            "snapshotStatus": if replacement.stable { "fresh" } else { "stale" },
            "capture": replacement.capture,
        }))
    }

    /// Type into the currently focused field. A snapshot ID, when supplied,
    /// must still match a fresh capture and its screen; staleness is rejected
    /// before any key is sent. Focus is not moved in this slice.
    pub fn type_text(&mut self, text: &str, snapshot_id: Option<&str>) -> Result<Value, AxError> {
        validate_text_size(text)?;
        // Validate and map before sending anything, so non-ASCII is a clean
        // unsupportedText with sentInput:false.
        let _ = text_to_events(text)?;
        if let Some(snapshot_id) = snapshot_id {
            let (old_pid, old_hash) = {
                let snapshot = self.store.resolve(snapshot_id, Instant::now())?;
                (snapshot.pid, snapshot.screen_hash.clone())
            };
            let (tree, display) = self.source.capture()?;
            let fresh_pid = tree.pid;
            let fresh_hash = tree.screen_hash();
            let fresh_capture = {
                let snapshot = self.store.install(tree, display);
                snapshot.capture(Instant::now(), Some("type"))
            };
            if fresh_pid != old_pid || fresh_hash != old_hash {
                return Err(AxError::screen_changed(
                    "The screen changed after this snapshot was taken, so nothing was typed.",
                )
                .capture(fresh_capture));
            }
        }
        self.input.type_text(text)?;
        let replacement = self.replacement_capture(Some("type"), 200);
        Ok(json!({
            "action": "type",
            "sentInput": true,
            "snapshotStatus": if replacement.stable { "fresh" } else { "stale" },
            "capture": replacement.capture,
        }))
    }

    pub fn point_in_display(&self, point: Point) -> Option<Point> {
        self.store
            .current()
            .map(|snapshot| snapshot.display.clamp_point(point))
    }

    /// Capture a replacement snapshot after input. A transitional tree during
    /// an app launch or navigation can contain the outgoing and incoming pages
    /// at once, so require three consecutive captures with the same content
    /// hash and at least one labelled control before calling the replacement
    /// fresh. A SpringBoard transitional tree has no labelled controls, so it
    /// cannot settle. Return the last capture either way and tell the caller
    /// whether it was stable.
    fn replacement_capture(&mut self, action: Option<&str>, delay_ms: u64) -> Replacement {
        let mut last: Option<(AxTree, DisplayContext, bool)> = None;
        let mut previous_hash: Option<String> = None;
        let mut stable_count = 0_u8;
        let deadline = Instant::now() + REPLACEMENT_BUDGET;
        for attempt in 0..25 {
            if Instant::now() >= deadline {
                break;
            }
            sleep(if attempt == 0 {
                Duration::from_millis(delay_ms)
            } else {
                Duration::from_millis(200)
            });
            if Instant::now() >= deadline {
                break;
            }
            if let Ok((tree, display)) = self.source.capture() {
                let hash = tree.screen_hash();
                let substantial = tree.nodes.len() > 2
                    && tree
                        .nodes
                        .first()
                        .is_some_and(|root| !root.children.is_empty())
                    && tree.nodes.iter().any(|node| {
                        node.is_visible()
                            && node.actions.iter().any(|action| action == "tap")
                            && node
                                .label
                                .as_deref()
                                .is_some_and(|label| !label.trim().is_empty())
                    });
                if substantial && previous_hash.as_deref() == Some(hash.as_str()) {
                    stable_count = stable_count.saturating_add(1);
                } else {
                    stable_count = u8::from(substantial);
                }
                previous_hash = Some(hash);
                let stable = stable_count >= 3;
                last = Some((tree, display, stable));
                if stable {
                    break;
                }
            }
        }
        let Some((tree, display, stable)) = last else {
            return Replacement {
                capture: None,
                stable: false,
            };
        };
        let snapshot = self.store.install(tree, display);
        Replacement {
            capture: Some(snapshot.capture(Instant::now(), action)),
            stable,
        }
    }
}

struct Replacement {
    capture: Option<Value>,
    stable: bool,
}

fn page_capture(
    capture: Value,
    row_offset: Option<usize>,
    row_limit: Option<usize>,
) -> (Value, &'static str, Option<usize>) {
    let offset = row_offset.unwrap_or(0);
    let limit = row_limit.unwrap_or(0);
    if offset == 0 && limit == 0 {
        return (capture, "fresh", None);
    }
    let mut capture = capture;
    let rows = capture
        .get("rows")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let start = offset.min(rows.len());
    let end = if limit == 0 {
        rows.len()
    } else {
        (start + limit).min(rows.len())
    };
    let page = rows[start..end].to_vec();
    let next = (end < rows.len()).then_some(end);
    if let Some(object) = capture.as_object_mut() {
        object.insert("rows".into(), Value::Array(page));
        object.insert("count".into(), json!(rows.len()));
        object.insert("nextRowOffset".into(), json!(next));
    }
    (capture, "fresh", next)
}

/// The tree projection is built from the snapshot's nodes so the tree and
/// capture describe the same read.
impl crate::snapshot::Snapshot {
    fn tree_json_for_capture(&self) -> Vec<Value> {
        let tree = AxTree {
            nodes: self.nodes.clone(),
            root: 0,
            pid: self.pid,
            truncated: self.truncated,
        };
        tree.tree_json()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::display::Rect;
    use crate::input::RecordingInput;

    struct FakeSource {
        trees: Vec<(AxTree, DisplayContext)>,
        calls: usize,
    }

    impl FakeSource {
        fn new(trees: Vec<(AxTree, DisplayContext)>) -> Self {
            assert!(!trees.is_empty());
            Self { trees, calls: 0 }
        }
    }

    impl CaptureSource for FakeSource {
        fn capture(&mut self) -> Result<(AxTree, DisplayContext), AxError> {
            let index = self.calls.min(self.trees.len() - 1);
            self.calls += 1;
            Ok(self.trees[index].clone())
        }
    }

    fn display() -> DisplayContext {
        DisplayContext::new("boot", "screen", 402.0, 874.0, 3.0)
    }

    fn tree(label: &str, pid: i32) -> AxTree {
        let root = crate::model::build_node(
            "AXApplication".into(),
            Some(" ".into()),
            None,
            None,
            None,
            None,
            None,
            None,
            Rect::new(0.0, 0.0, 402.0, 874.0),
            true,
            false,
            false,
            pid,
            None,
            Vec::new(),
        );
        let mut button = crate::model::build_node(
            "AXButton".into(),
            Some(label.into()),
            None,
            Some(label.to_lowercase()),
            None,
            None,
            None,
            None,
            Rect::new(10.0, 10.0, 100.0, 40.0),
            true,
            false,
            false,
            pid,
            None,
            Vec::new(),
        );
        button.parent = Some(0);
        let mut nodes = vec![root, button];
        nodes[0].children = vec![1];
        nodes[1].depth = 2;
        // A realistic capture has at least a status-bar observation in addition
        // to the app root and its controls. Replacement stability ignores a
        // two-node transitional tree.
        let mut status = crate::model::build_node(
            "AXStaticText".into(),
            Some("2:38 AM".into()),
            None,
            None,
            None,
            None,
            None,
            None,
            Rect::new(0.0, 10.0, 80.0, 20.0),
            true,
            false,
            false,
            pid,
            None,
            Vec::new(),
        );
        status.parent = Some(0);
        status.depth = 2;
        nodes.push(status);
        nodes[0].children.push(2);
        crate::model::finish_actions(&mut nodes);
        AxTree {
            nodes,
            root: 0,
            pid,
            truncated: false,
        }
    }

    fn session(trees: Vec<(AxTree, DisplayContext)>) -> Session<FakeSource, RecordingInput> {
        Session::new(FakeSource::new(trees), RecordingInput::default())
    }

    fn snapshot_id(result: &Value) -> String {
        result["capture"]["snapshotID"].as_str().unwrap().to_owned()
    }

    #[test]
    fn ref_tap_uses_the_fresh_activation_point_and_returns_a_replacement() {
        let settings = tree("Settings", 7);
        let mut session = session(vec![
            (settings.clone(), display()),
            (settings.clone(), display()),
            (settings, display()),
        ]);
        let described = session.describe("agent", None, None, None, None).unwrap();
        let id = snapshot_id(&described);
        let result = session.tap_ref(&id, "e2", None).unwrap();
        assert_eq!(result["sentInput"], true);
        assert_eq!(result["point"]["x"], 60.0);
        assert_eq!(result["point"]["y"], 30.0);
        assert!(result["capture"]["snapshotID"].is_string());
        let events = &session.input.events;
        assert_eq!(events.len(), 2);
        assert!(events[0].starts_with("down 60.00,30.00"));
        assert!(events[1].starts_with("up 60.00,30.00"));
    }

    #[test]
    fn a_changed_screen_rejects_the_ref_without_input() {
        let mut session = session(vec![
            (tree("Settings", 7), display()),
            (tree("Safari", 7), display()),
        ]);
        let described = session.describe("agent", None, None, None, None).unwrap();
        let id = snapshot_id(&described);
        let error = session.tap_ref(&id, "e2", None).unwrap_err();
        assert_eq!(error.code, "screenChanged");
        assert!(!error.sent_input);
        assert!(error.capture.is_some());
        assert!(session.input.events.is_empty());
    }

    #[test]
    fn an_unknown_snapshot_id_is_rejected_before_capture_or_input() {
        let mut session = session(vec![(tree("Settings", 7), display())]);
        session
            .store
            .install_at(tree("Settings", 7), display(), Instant::now());
        let error = session.tap_ref("not-a-snapshot", "e2", None).unwrap_err();
        assert_eq!(error.code, "snapshotMissing");
        assert!(session.input.events.is_empty());
        assert_eq!(session.source.calls, 0);
    }

    #[test]
    fn an_expired_snapshot_is_rejected_before_capture_or_input() {
        let mut session = session(vec![(tree("Settings", 7), display())]);
        let now = Instant::now();
        session.store.install_at(
            tree("Settings", 7),
            display(),
            now - Duration::from_secs(61),
        );
        let id = session.store.current().unwrap().id.clone();
        let error = session.tap_ref(&id, "e2", None).unwrap_err();
        assert_eq!(error.code, "snapshotExpired");
        assert!(session.input.events.is_empty());
        assert_eq!(session.source.calls, 0);
    }

    #[test]
    fn non_ascii_typing_fails_before_input() {
        let mut session = session(vec![(tree("Settings", 7), display())]);
        let error = session.type_text("café", None).unwrap_err();
        assert_eq!(error.code, "unsupportedText");
        assert!(!error.sent_input);
        assert!(session.input.events.is_empty());
    }

    #[test]
    fn typing_with_a_stale_snapshot_sends_no_keys() {
        let mut session = session(vec![
            (tree("Settings", 7), display()),
            (tree("Safari", 7), display()),
        ]);
        let described = session.describe("agent", None, None, None, None).unwrap();
        let id = snapshot_id(&described);
        let error = session.type_text("general", Some(&id)).unwrap_err();
        assert_eq!(error.code, "screenChanged");
        assert!(!error.sent_input);
        assert!(error.capture.is_some());
        assert!(session.input.events.is_empty());
    }

    #[test]
    fn typing_with_a_fresh_snapshot_types() {
        let settings = tree("Settings", 7);
        let mut session = session(vec![
            (settings.clone(), display()),
            (settings.clone(), display()),
            (settings, display()),
        ]);
        let described = session.describe("agent", None, None, None, None).unwrap();
        let id = snapshot_id(&described);
        let result = session.type_text("general", Some(&id)).unwrap();
        assert_eq!(result["sentInput"], true);
        assert_eq!(session.input.events.len(), 7);
    }

    #[test]
    fn a_transitional_replacement_is_not_reported_fresh() {
        let home = tree("Settings", 7);
        let mut transitional = tree("Settings", 7);
        // Four nodes: the outgoing page plus the incoming page's heading.
        let mut heading = crate::model::build_node(
            "AXHeading".into(),
            Some("General".into()),
            None,
            None,
            None,
            None,
            None,
            None,
            Rect::new(0.0, 100.0, 200.0, 40.0),
            true,
            false,
            false,
            7,
            None,
            Vec::new(),
        );
        heading.parent = Some(0);
        transitional.nodes.push(heading);
        transitional.nodes[0].children.push(3);
        crate::model::finish_actions(&mut transitional.nodes);
        let general = tree("General", 7);

        let mut session = session(vec![
            (home.clone(), display()),
            (home, display()),
            (transitional, display()),
            (general.clone(), display()),
            (general, display()),
        ]);
        let described = session.describe("agent", None, None, None, None).unwrap();
        let id = snapshot_id(&described);
        let result = session.tap_ref(&id, "e2", None).unwrap();
        assert_eq!(result["sentInput"], true);
        assert_eq!(result["snapshotStatus"], "fresh");
        assert!(
            result["capture"]["rows"]
                .as_array()
                .unwrap()
                .iter()
                .any(|row| row.as_str().unwrap().contains("General"))
        );
    }

    #[test]
    fn ascii_typing_sends_one_key_per_character() {
        let mut session = session(vec![(tree("Settings", 7), display())]);
        let result = session.type_text("general", None).unwrap();
        assert_eq!(result["sentInput"], true);
        assert_eq!(session.input.events.len(), 7);
        assert!(session.input.events[0].contains("key 10"));
    }
}
