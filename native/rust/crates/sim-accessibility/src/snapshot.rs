//! Snapshot table with AXe's 60-second TTL and one previous snapshot for
//! diagnostics. Actions always validate against the current table.

use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use uuid::Uuid;

use crate::display::DisplayContext;
use crate::error::AxError;
use crate::model::{AxNode, AxTree, NativeIdentity};

pub const SNAPSHOT_TTL: Duration = Duration::from_secs(60);

#[derive(Debug, Clone)]
pub struct Snapshot {
    pub id: String,
    pub created_at: Instant,
    pub expires_at: Instant,
    pub pid: i32,
    pub screen_hash: String,
    pub nodes: Vec<AxNode>,
    pub display: DisplayContext,
    pub truncated: bool,
}

impl Snapshot {
    pub fn from_tree(tree: AxTree, display: DisplayContext, now: Instant) -> Self {
        Self {
            id: Uuid::new_v4().to_string(),
            created_at: now,
            expires_at: now + SNAPSHOT_TTL,
            pid: tree.pid,
            screen_hash: tree.screen_hash(),
            nodes: tree.nodes,
            display,
            truncated: tree.truncated,
        }
    }

    pub fn remaining_seconds(&self, now: Instant) -> u64 {
        self.expires_at
            .saturating_duration_since(now)
            .as_secs()
            .min(SNAPSHOT_TTL.as_secs())
    }

    pub fn is_expired(&self, now: Instant) -> bool {
        now >= self.expires_at
    }

    pub fn node(&self, index: usize) -> Option<&AxNode> {
        self.nodes.get(index)
    }

    pub fn signature(&self, index: usize) -> Option<TargetSignature> {
        self.nodes.get(index).map(TargetSignature::from_node)
    }

    pub fn capture(&self, now: Instant, last_action: Option<&str>) -> Value {
        let rows = crate::model::build_agent_rows(&self.nodes);
        let targets = self
            .nodes
            .iter()
            .enumerate()
            .filter(|(_, node)| {
                node.is_visible() && node.actions.iter().any(|action| action == "tap")
            })
            .map(|(index, _)| crate::refs::ref_for(index))
            .collect::<Vec<_>>();
        json!({
            "snapshotID": &self.id,
            "expiresInSeconds": self.remaining_seconds(now),
            "pid": self.pid,
            "rows": &rows,
            "screen": self.display.screen_array(),
            "screenHash": &self.screen_hash,
            "count": rows.len(),
            "targets": &targets,
            "truncated": self.truncated,
            "nextRowOffset": Value::Null,
            "context": &self.display,
            "snapshotStatus": if self.is_expired(now) { "expired" } else { "fresh" },
            "lastAction": last_action,
        })
    }
}

/// The identity fields used to prove a ref still names the same control after
/// a fresh capture. Native identity wins; semantics are the fallback.
#[derive(Debug, Clone, PartialEq)]
pub struct TargetSignature {
    pub native: Option<NativeIdentity>,
    pub role: String,
    pub label: Option<String>,
    pub value: Option<String>,
    pub identifier: Option<String>,
    pub activation: sim_protocol::geometry::Point,
    pub frame: crate::display::Rect,
}

impl TargetSignature {
    pub fn from_node(node: &AxNode) -> Self {
        Self {
            native: node.native,
            role: node.role.clone(),
            label: node.label.clone(),
            value: node.value.clone(),
            identifier: node.identifier.clone(),
            activation: node.activation,
            frame: node.frame,
        }
    }
}

/// Find the same control in a fresh tree. Refs are not reused as coordinates;
/// the fresh node's own activation point is returned.
pub fn find_target(nodes: &[AxNode], signature: &TargetSignature) -> Option<usize> {
    if let Some(native) = signature.native
        && let Some((index, _)) = nodes
            .iter()
            .enumerate()
            .find(|(_, node)| node.native == Some(native))
    {
        return Some(index);
    }

    let mut semantic: Vec<usize> = nodes
        .iter()
        .enumerate()
        .filter(|(_, node)| {
            node.role == signature.role
                && node.label == signature.label
                && node.value == signature.value
                && node.identifier == signature.identifier
        })
        .map(|(index, _)| index)
        .collect();
    semantic.retain(|index| {
        let frame = nodes[*index].frame;
        frame.roughly_equals(signature.frame, 1.0) || frame_contains(frame, signature.activation)
    });
    match semantic.len() {
        1 => semantic.first().copied(),
        _ => None,
    }
}

fn frame_contains(frame: crate::display::Rect, point: sim_protocol::geometry::Point) -> bool {
    point.x >= frame.x
        && point.y >= frame.y
        && point.x <= frame.x + frame.width
        && point.y <= frame.y + frame.height
}

#[derive(Debug, Default)]
pub struct SnapshotStore {
    current: Option<Snapshot>,
    previous: Option<Snapshot>,
    persist_path: Option<PathBuf>,
}

#[derive(Debug, Serialize, Deserialize)]
struct PersistedSnapshot {
    version: u32,
    id: String,
    created_unix_ms: u64,
    pid: i32,
    screen_hash: String,
    nodes: Vec<AxNode>,
    display: DisplayContext,
    truncated: bool,
}

fn persist_path(udid: &str) -> PathBuf {
    let uid = unsafe { libc::geteuid() };
    std::env::temp_dir()
        .join("opencode-ios-sim")
        .join(format!("ax-{uid}"))
        .join(format!("{}-snapshot.json", crate::model::fnv1a_hex(udid)))
}

fn write_persisted(path: &Path, snapshot: &Snapshot) -> Result<(), AxError> {
    let created_unix_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64;
    let persisted = PersistedSnapshot {
        version: 1,
        id: snapshot.id.clone(),
        created_unix_ms,
        pid: snapshot.pid,
        screen_hash: snapshot.screen_hash.clone(),
        nodes: snapshot.nodes.clone(),
        display: snapshot.display.clone(),
        truncated: snapshot.truncated,
    };
    let text = serde_json::to_vec(&persisted)
        .map_err(|error| AxError::internal(format!("couldn't serialize the snapshot: {error}")))?;
    let temporary = path.with_extension("tmp");
    fs::write(&temporary, text).map_err(|error| {
        AxError::internal(format!(
            "couldn't write the snapshot {}: {error}",
            temporary.display()
        ))
    })?;
    let _ = fs::set_permissions(&temporary, fs::Permissions::from_mode(0o600));
    fs::rename(&temporary, path).map_err(|error| {
        AxError::internal(format!(
            "couldn't install the snapshot {}: {error}",
            path.display()
        ))
    })?;
    Ok(())
}

fn load_persisted(path: &Path) -> Result<Option<Snapshot>, AxError> {
    let text = fs::read(path)
        .map_err(|error| AxError::internal(format!("couldn't read {}: {error}", path.display())))?;
    let persisted: PersistedSnapshot = serde_json::from_slice(&text)
        .map_err(|error| AxError::protocol(format!("invalid snapshot file: {error}")))?;
    if persisted.version != 1 {
        return Ok(None);
    }
    let now_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64;
    let age_ms = now_ms.saturating_sub(persisted.created_unix_ms);
    let created_at = Instant::now() - Duration::from_millis(age_ms);
    Ok(Some(Snapshot {
        id: persisted.id,
        created_at,
        expires_at: created_at + SNAPSHOT_TTL,
        pid: persisted.pid,
        screen_hash: persisted.screen_hash,
        nodes: persisted.nodes,
        display: persisted.display,
        truncated: persisted.truncated,
    }))
}

impl SnapshotStore {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn install(&mut self, tree: AxTree, display: DisplayContext) -> &Snapshot {
        self.install_at(tree, display, Instant::now())
    }

    pub fn install_at(&mut self, tree: AxTree, display: DisplayContext, now: Instant) -> &Snapshot {
        let snapshot = Snapshot::from_tree(tree, display, now);
        if let Some(current) = self.current.take() {
            self.previous = Some(current);
        }
        self.current = Some(snapshot);
        self.persist_current();
        self.current.as_ref().expect("just installed")
    }

    /// Share the snapshot table with a later one-shot process. The file lives
    /// under `$TMPDIR/opencode-ios-sim/ax-<uid>/` and is 0600.
    pub fn enable_persistence(&mut self, udid: &str) -> Result<(), AxError> {
        let path = persist_path(udid);
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).map_err(|error| {
                AxError::internal(format!(
                    "couldn't create the snapshot directory {}: {error}",
                    parent.display()
                ))
            })?;
            let _ = fs::set_permissions(parent, fs::Permissions::from_mode(0o700));
        }
        self.persist_path = Some(path.clone());
        if path.is_file() {
            match load_persisted(&path) {
                Ok(Some(snapshot)) => {
                    self.current = Some(snapshot);
                }
                Ok(None) => {}
                Err(error) => {
                    eprintln!(
                        "ios-sim-ax: ignoring snapshot file {}: {error}",
                        path.display()
                    );
                }
            }
        }
        Ok(())
    }

    fn persist_current(&self) {
        let (Some(path), Some(current)) = (&self.persist_path, &self.current) else {
            return;
        };
        if let Err(error) = write_persisted(path, current) {
            eprintln!(
                "ios-sim-ax: couldn't persist the snapshot to {}: {error}",
                path.display()
            );
        }
    }

    pub fn current(&self) -> Option<&Snapshot> {
        self.current.as_ref()
    }

    pub fn previous(&self) -> Option<&Snapshot> {
        self.previous.as_ref()
    }

    /// Resolve a snapshot ID to the current snapshot. Expired snapshots are
    /// reported before missing/replaced ones so the caller gets an actionable
    /// recovery.
    pub fn resolve(&self, id: &str, now: Instant) -> Result<&Snapshot, AxError> {
        let Some(current) = &self.current else {
            return Err(AxError::snapshot_missing(
                "No accessibility snapshot has been captured yet.",
            ));
        };
        if current.id != id {
            return Err(AxError::snapshot_missing(format!(
                "Snapshot {id} is not current; capture a new one before using this ref."
            )));
        }
        if current.is_expired(now) {
            return Err(AxError::snapshot_expired(format!(
                "Snapshot {id} expired after 60 seconds; capture a new one."
            )));
        }
        Ok(current)
    }

    pub fn replace_after_action(&mut self, tree: AxTree, display: DisplayContext) -> &Snapshot {
        self.install(tree, display)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::display::Rect;

    fn tree(label: &str) -> AxTree {
        let mut node = crate::model::build_node(
            "AXButton".into(),
            Some(label.into()),
            None,
            None,
            None,
            None,
            None,
            None,
            Rect::new(10.0, 10.0, 100.0, 40.0),
            true,
            false,
            false,
            7,
            None,
            Vec::new(),
        );
        node.actions = vec!["tap".into()];
        AxTree {
            nodes: vec![node],
            root: 0,
            pid: 7,
            truncated: false,
        }
    }

    fn display() -> DisplayContext {
        DisplayContext::new("boot", "screen", 402.0, 874.0, 3.0)
    }

    #[test]
    fn a_new_capture_replaces_the_current_snapshot() {
        let mut store = SnapshotStore::new();
        let first = store
            .install_at(tree("Settings"), display(), Instant::now())
            .id
            .clone();
        let second = store
            .install_at(tree("Settings"), display(), Instant::now())
            .id
            .clone();
        assert_ne!(first, second);
        assert_eq!(store.current().unwrap().id, second);
        assert_eq!(store.previous().unwrap().id, first);
        assert!(store.resolve(&first, Instant::now()).is_err());
        assert!(store.resolve(&second, Instant::now()).is_ok());
    }

    #[test]
    fn old_snapshots_report_expiry_not_missing() {
        let mut store = SnapshotStore::new();
        let now = Instant::now();
        let old = now - Duration::from_secs(61);
        let id = store
            .install_at(tree("Settings"), display(), old)
            .id
            .clone();
        let error = store.resolve(&id, now).unwrap_err();
        assert_eq!(error.code, "snapshotExpired");
        assert!(!error.sent_input);
    }

    #[test]
    fn an_unknown_id_is_snapshot_missing() {
        let mut store = SnapshotStore::new();
        store.install_at(tree("Settings"), display(), Instant::now());
        let error = store.resolve("nope", Instant::now()).unwrap_err();
        assert_eq!(error.code, "snapshotMissing");
    }
}
