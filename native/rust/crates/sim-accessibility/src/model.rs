//! Owned tree data, AXe-compatible role/action normalization, agent rows, and
//! the legacy nested tree projection.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use sim_protocol::geometry::Point;

use crate::display::{Rect, activation_point, round2};

/// A stable per-capture identity derived from the private translation object.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct NativeIdentity {
    pub pid: i32,
    pub object_id: u64,
}

/// One owned accessibility node. The vector index is the preorder index and
/// therefore the ref number minus one.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AxNode {
    pub parent: Option<usize>,
    pub children: Vec<usize>,
    pub depth: usize,
    pub role_raw: String,
    pub role: String,
    pub subrole: Option<String>,
    pub role_description: Option<String>,
    pub label: Option<String>,
    pub value: Option<String>,
    pub identifier: Option<String>,
    pub title: Option<String>,
    pub help: Option<String>,
    pub frame: Rect,
    pub activation: Point,
    pub enabled: bool,
    pub focused: bool,
    pub hidden: bool,
    pub pid: i32,
    pub native: Option<NativeIdentity>,
    pub actions: Vec<String>,
    pub custom_actions: Vec<String>,
}

impl AxNode {
    pub fn reference(&self, index: usize) -> String {
        crate::refs::ref_for(index)
    }

    pub fn is_visible(&self) -> bool {
        !self.hidden
            && self.frame.is_visible()
            && !matches!(self.role.as_str(), "application" | "window")
    }
}

#[derive(Debug, Clone)]
pub struct AxTree {
    pub nodes: Vec<AxNode>,
    pub root: usize,
    pub pid: i32,
    pub truncated: bool,
}

impl AxTree {
    pub fn node_count(&self) -> usize {
        self.nodes.len()
    }

    pub fn rows(&self) -> Vec<String> {
        build_agent_rows(&self.nodes)
    }

    pub fn targets(&self) -> Vec<String> {
        self.nodes
            .iter()
            .enumerate()
            .filter(|(_, node)| {
                node.is_visible() && node.actions.iter().any(|action| action == "tap")
            })
            .map(|(index, _)| crate::refs::ref_for(index))
            .collect()
    }

    /// FNV-1a over stable, visible content. Status-bar text and clock values are
    /// normalized so a minute boundary does not look like a screen change.
    pub fn screen_hash(&self) -> String {
        fnv1a_hex(&self.fingerprint_lines().join("\n"))
    }

    pub fn fingerprint_lines(&self) -> Vec<String> {
        self.nodes
            .iter()
            .filter(|node| node.is_visible())
            .filter(|node| node.frame.y > 50.0 || node.depth > 1)
            .map(|node| {
                format!(
                    "{}|{}|{}|{}|{}|{}|{}",
                    node.role,
                    normalize_volatile(node.label.as_deref().unwrap_or_default()),
                    normalize_volatile(node.value.as_deref().unwrap_or_default()),
                    node.identifier.as_deref().unwrap_or_default(),
                    node.actions.join(","),
                    round2(node.frame.x),
                    round2(node.frame.y)
                )
            })
            .collect()
    }

    pub fn tree_json(&self) -> Vec<Value> {
        let mut roots = Vec::new();
        if self.root < self.nodes.len() {
            roots.push(self.tree_node_json(self.root, 0));
        }
        roots
    }

    fn tree_node_json(&self, index: usize, depth: usize) -> Value {
        let node = &self.nodes[index];
        let mut object = serde_json::Map::new();
        object.insert(
            "AXFrame".into(),
            Value::String(node.frame.ax_frame_string()),
        );
        if let Some(label) = &node.label {
            object.insert("AXLabel".into(), Value::String(label.clone()));
        }
        if let Some(identifier) = &node.identifier {
            object.insert("AXUniqueId".into(), Value::String(identifier.clone()));
        }
        if let Some(value) = &node.value {
            object.insert("AXValue".into(), Value::String(value.clone()));
        }
        object.insert(
            "frame".into(),
            serde_json::to_value(node.frame.rounded()).unwrap_or(Value::Null),
        );
        object.insert("role".into(), Value::String(node.role_raw.clone()));
        object.insert(
            "type".into(),
            Value::String(strip_ax_prefix(&node.role_raw).to_owned()),
        );
        object.insert("pid".into(), Value::Number(node.pid.into()));
        object.insert("enabled".into(), Value::Bool(node.enabled));
        if depth < 64 {
            let children = node
                .children
                .iter()
                .map(|child| self.tree_node_json(*child, depth + 1))
                .collect();
            object.insert("children".into(), Value::Array(children));
        }
        Value::Object(object)
    }
}

fn normalize_volatile(text: &str) -> String {
    let trimmed = text.trim();
    if is_clock(trimmed) || is_status_text(trimmed) {
        return "<status>".into();
    }
    text.replace('|', "¦")
}

fn is_clock(text: &str) -> bool {
    let (time, suffix) = match text.split_once(' ') {
        Some((time, suffix)) => (time, Some(suffix)),
        None => (text, None),
    };
    if let Some(suffix) = suffix
        && !matches!(suffix, "AM" | "PM")
    {
        return false;
    }
    let mut parts = time.split(':');
    let Some(hour) = parts.next() else {
        return false;
    };
    let Some(minute) = parts.next() else {
        return false;
    };
    hour.len() <= 2
        && minute.len() == 2
        && hour.chars().all(|character| character.is_ascii_digit())
        && minute.chars().all(|character| character.is_ascii_digit())
}

fn is_status_text(text: &str) -> bool {
    matches!(
        text,
        "Wi-Fi" | "No signal" | "Not charging" | "Charging" | "100% battery power"
    ) || text.ends_with("battery power")
        || text.ends_with("Wi-Fi bars")
        || text.contains("Wi-Fi bars")
}

pub fn fnv1a_hex(text: &str) -> String {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in text.as_bytes() {
        hash ^= u64::from(*byte);
        hash = hash.wrapping_mul(0x0000_0100_0000_01b3);
    }
    format!("{hash:016x}")
}

/// Strip the `AX` prefix without changing the rest of the role.
pub fn strip_ax_prefix(role: &str) -> &str {
    role.strip_prefix("AX").unwrap_or(role)
}

/// AXe's compact role vocabulary. Unknown roles fall back to a lower-case
/// hyphenated form rather than being dropped.
pub fn normalize_role(role: &str) -> String {
    let stripped = strip_ax_prefix(role);
    let known = match stripped {
        "Button" => Some("button"),
        "StaticText" => Some("text"),
        "TextField" | "SecureTextField" | "SearchField" => Some("text-field"),
        "TextArea" => Some("text-view"),
        "ScrollArea" => Some("scroll-view"),
        "Slider" => Some("slider"),
        "Image" => Some("image"),
        "Switch" | "Toggle" => Some("switch"),
        "Cell" => Some("cell"),
        "Link" => Some("link"),
        "Group" | "Other" => Some("other"),
        "Application" => Some("application"),
        "Window" => Some("window"),
        "NavigationBar" => Some("navigation-bar"),
        "TabBar" => Some("tab-bar"),
        "Table" => Some("table"),
        "Row" => Some("row"),
        "Menu" => Some("menu"),
        "MenuItem" => Some("menu-item"),
        "Toolbar" => Some("toolbar"),
        "WebArea" => Some("web-area"),
        "Heading" => Some("heading"),
        "CheckBox" => Some("check-box"),
        "RadioButton" => Some("radio-button"),
        "PopUpButton" => Some("pop-up-button"),
        "ProgressIndicator" => Some("progress-indicator"),
        "SegmentedControl" => Some("segmented-control"),
        _ => None,
    };
    if let Some(role) = known {
        return role.to_owned();
    }
    let mut output = String::new();
    for (index, character) in stripped.chars().enumerate() {
        if character.is_ascii_uppercase() && index > 0 {
            output.push('-');
        }
        output.push(character.to_ascii_lowercase());
    }
    if output.is_empty() {
        "other".into()
    } else {
        output
    }
}

/// Conservative action derivation. The first slice only exposes actions the
/// input layer can actually perform (tap/keyboard/swipe markers).
pub fn derive_actions(
    role: &str,
    enabled: bool,
    hidden: bool,
    label: Option<&str>,
    value: Option<&str>,
    identifier: Option<&str>,
    children: usize,
) -> Vec<String> {
    if hidden {
        return Vec::new();
    }
    let mut actions = Vec::new();
    match role {
        "button" | "link" | "cell" | "tab" | "menu-item" | "check-box" | "radio-button"
        | "segmented-control" | "pop-up-button" => {
            if enabled {
                actions.push("tap".into());
            }
        }
        "switch" => {
            if enabled {
                actions.push("tap".into());
            }
        }
        "text-field" | "text-view" => {
            if enabled {
                actions.push("tap".into());
            }
        }
        "scroll-view" => {
            actions.push("swipe".into());
        }
        "slider" => {
            actions.push("sliderEndpoint".into());
        }
        "text" | "image" | "heading" => {
            if label.is_some_and(|text| !text.is_empty())
                || value.is_some_and(|text| !text.is_empty())
            {
                actions.push("text".into());
            }
        }
        "other" => {
            if let Some(label) = label.or(identifier) {
                if label.starts_with("widget-stack:") {
                    actions.push("pinchWithin".into());
                }
                if label == "Home screen icons" {
                    actions.push("pinchWithin".into());
                    actions.push("swipe".into());
                }
                if label == "Dock" || label == "spotlight-pill" {
                    actions.push("pinchWithin".into());
                }
            }
            if actions.is_empty() && children >= 4 {
                actions.push("swipe".into());
            }
        }
        _ => {}
    }
    actions
}

pub fn build_agent_rows(nodes: &[AxNode]) -> Vec<String> {
    let mut rows = Vec::new();
    for (index, node) in nodes.iter().enumerate() {
        if !node.is_visible() || node.actions.is_empty() {
            continue;
        }
        // Observation rows only need content; control rows can be empty.
        let observation = node.actions.len() == 1 && node.actions[0] == "text";
        if observation && node.label.as_deref().unwrap_or_default().is_empty() {
            continue;
        }
        // A static text that only duplicates its actionable parent is noise in
        // the compact projection; AXe suppresses the same redundancy.
        if observation
            && node.identifier.is_none()
            && node.value.is_none()
            && node
                .parent
                .and_then(|parent| nodes.get(parent))
                .is_some_and(|parent| parent.label == node.label && !parent.actions.is_empty())
        {
            continue;
        }
        // Synthetic scroll indicators are not independent slider targets.
        if node.role == "slider"
            && node
                .label
                .as_deref()
                .is_some_and(|label| label.contains("scroll bar"))
        {
            continue;
        }
        // An unlabelled group with only a swipe marker has no usable identity.
        if node.role == "other"
            && node.label.is_none()
            && node.identifier.is_none()
            && node.actions.iter().all(|action| action == "swipe")
        {
            continue;
        }
        let reference = crate::refs::ref_for(index);
        // AXe uses the identifier as the row label when AXDescription is empty
        // (for example a sidebar collection view).
        let label = node
            .label
            .as_deref()
            .or(node.identifier.as_deref())
            .unwrap_or_default();
        rows.push(format!(
            "{}|{}|{}|{}|{}",
            reference,
            node.actions.join(","),
            node.role,
            escape_row_text(label),
            escape_row_text(node.value.as_deref().unwrap_or_default())
        ));
    }
    rows
}

fn escape_row_text(text: &str) -> String {
    text.replace('|', "¦")
        .replace(['\n', '\r'], " ")
        .trim()
        .to_owned()
}

#[allow(clippy::too_many_arguments)]
pub fn build_node(
    role_raw: String,
    label: Option<String>,
    value: Option<String>,
    identifier: Option<String>,
    title: Option<String>,
    help: Option<String>,
    subrole: Option<String>,
    role_description: Option<String>,
    frame: Rect,
    enabled: bool,
    focused: bool,
    hidden: bool,
    pid: i32,
    native: Option<NativeIdentity>,
    custom_actions: Vec<String>,
) -> AxNode {
    let role = normalize_role(&role_raw);
    let activation = activation_point(&role, frame);
    AxNode {
        parent: None,
        children: Vec::new(),
        depth: 0,
        role_raw,
        role,
        subrole,
        role_description,
        label,
        value,
        identifier,
        title,
        help,
        frame,
        activation,
        enabled,
        focused,
        hidden,
        pid,
        native,
        actions: Vec::new(),
        custom_actions,
    }
}

/// Fill `actions` once parent/child relationships are known.
pub fn finish_actions(nodes: &mut [AxNode]) {
    for node in nodes.iter_mut() {
        node.actions = derive_actions(
            &node.role,
            node.enabled,
            node.hidden,
            node.label.as_deref(),
            node.value.as_deref(),
            node.identifier.as_deref(),
            node.children.len(),
        );
    }
}

/// Build the nested legacy tree projection from the flat preorder vector.
pub fn attach_children(nodes: &mut [AxNode]) {
    for index in 0..nodes.len() {
        let parent = nodes[index].parent;
        if let Some(parent) = parent
            && parent < nodes.len()
        {
            nodes[parent].children.push(index);
        }
    }
    for index in 0..nodes.len() {
        let depth = match nodes[index].parent {
            Some(parent) if parent < index => nodes[parent].depth + 1,
            _ => 0,
        };
        nodes[index].depth = depth;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roles_are_normalized_like_axe_agent_rows() {
        assert_eq!(normalize_role("AXButton"), "button");
        assert_eq!(normalize_role("AXStaticText"), "text");
        assert_eq!(normalize_role("AXTextField"), "text-field");
        assert_eq!(normalize_role("AXScrollArea"), "scroll-view");
        assert_eq!(normalize_role("AXOther"), "other");
        assert_eq!(normalize_role("AXPrivacyIndicator"), "privacy-indicator");
        assert_eq!(normalize_role(""), "other");
    }

    #[test]
    fn buttons_tap_scroll_views_swipe_and_text_observes() {
        assert_eq!(
            derive_actions("button", true, false, Some("Settings"), None, None, 0),
            vec!["tap"]
        );
        assert_eq!(
            derive_actions("scroll-view", true, false, None, None, None, 5),
            vec!["swipe"]
        );
        assert_eq!(
            derive_actions("text", true, false, Some("Search"), None, None, 0),
            vec!["text"]
        );
        assert_eq!(
            derive_actions("slider", true, false, Some("Page control"), None, None, 0),
            vec!["sliderEndpoint"]
        );
    }

    #[test]
    fn hidden_or_disabled_controls_do_not_tap() {
        assert!(derive_actions("button", false, false, Some("x"), None, None, 0).is_empty());
        assert!(derive_actions("button", true, true, Some("x"), None, None, 0).is_empty());
    }

    #[test]
    fn identifier_named_areas_get_pinch_markers() {
        assert_eq!(
            derive_actions(
                "other",
                true,
                false,
                None,
                None,
                Some("Home screen icons"),
                2
            ),
            vec!["pinchWithin", "swipe"]
        );
        assert_eq!(
            derive_actions(
                "other",
                true,
                false,
                None,
                None,
                Some("widget-stack:<A>"),
                1
            ),
            vec!["pinchWithin"]
        );
        assert_eq!(
            derive_actions("other", true, false, None, None, Some("spotlight-pill"), 1),
            vec!["pinchWithin"]
        );
    }

    #[test]
    fn row_text_escapes_pipes_and_newlines() {
        assert_eq!(escape_row_text("a|b\nc"), "a¦b c");
    }

    #[test]
    fn compact_rows_drop_redundant_text_and_synthetic_scroll_targets() {
        let mut parent = build_node(
            "AXButton".into(),
            Some("About".into()),
            None,
            None,
            None,
            None,
            None,
            None,
            Rect::new(0.0, 0.0, 100.0, 40.0),
            true,
            false,
            false,
            1,
            None,
            Vec::new(),
        );
        parent.actions = vec!["tap".into()];
        let mut child = build_node(
            "AXStaticText".into(),
            Some("About".into()),
            None,
            None,
            None,
            None,
            None,
            None,
            Rect::new(10.0, 10.0, 80.0, 20.0),
            true,
            false,
            false,
            1,
            None,
            Vec::new(),
        );
        child.parent = Some(0);
        child.actions = vec!["text".into()];
        let mut scrollbar = build_node(
            "AXSlider".into(),
            Some("Vertical scroll bar, 2 pages".into()),
            None,
            None,
            None,
            None,
            None,
            None,
            Rect::new(390.0, 100.0, 8.0, 100.0),
            true,
            false,
            false,
            1,
            None,
            Vec::new(),
        );
        scrollbar.actions = vec!["sliderEndpoint".into()];
        let mut anonymous = build_node(
            "AXGroup".into(),
            None,
            None,
            None,
            None,
            None,
            None,
            None,
            Rect::new(0.0, 0.0, 100.0, 100.0),
            true,
            false,
            false,
            1,
            None,
            Vec::new(),
        );
        anonymous.actions = vec!["swipe".into()];

        let rows = build_agent_rows(&[parent, child, scrollbar, anonymous]);
        assert_eq!(rows, vec!["e1|tap|button|About|"]);
    }

    #[test]
    fn hash_is_stable_and_sensitive() {
        assert_eq!(fnv1a_hex("abc"), fnv1a_hex("abc"));
        assert_ne!(fnv1a_hex("abc"), fnv1a_hex("abd"));
        assert_eq!(fnv1a_hex("abc").len(), 16);
    }

    #[test]
    fn clock_and_status_text_are_volatile() {
        assert_eq!(normalize_volatile("1:43 AM"), "<status>");
        assert_eq!(normalize_volatile("12:05"), "<status>");
        assert_eq!(normalize_volatile("Wi-Fi"), "<status>");
        assert_eq!(normalize_volatile("Settings"), "Settings");
        assert_eq!(normalize_volatile("Meeting at 1:43"), "Meeting at 1:43");
    }
}
