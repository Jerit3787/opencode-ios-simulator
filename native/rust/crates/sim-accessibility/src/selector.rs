//! Exact label/id selection. Advanced selectors (regex, contains, frame)
//! remain AXe's responsibility in the first slice.

use crate::error::AxError;
use crate::model::{AxNode, strip_ax_prefix};

#[derive(Debug, Clone, Default, PartialEq)]
pub struct TargetSelector {
    pub label: Option<String>,
    pub identifier: Option<String>,
    pub element_type: Option<String>,
}

impl TargetSelector {
    pub fn is_empty(&self) -> bool {
        self.label.is_none() && self.identifier.is_none() && self.element_type.is_none()
    }
}

/// Exactly one visible, enabled match is required.
pub fn select(nodes: &[AxNode], selector: &TargetSelector) -> Result<usize, AxError> {
    if selector.label.is_none() && selector.identifier.is_none() {
        return Err(AxError::target_missing(
            "A label or identifier is required for this selector.",
        ));
    }

    let matches: Vec<usize> = nodes
        .iter()
        .enumerate()
        .filter(|(_, node)| node.is_visible() && node.enabled)
        .filter(|(_, node)| {
            if let Some(label) = &selector.label
                && node.label.as_deref() != Some(label.as_str())
            {
                return false;
            }
            if let Some(identifier) = &selector.identifier
                && node.identifier.as_deref() != Some(identifier.as_str())
            {
                return false;
            }
            if let Some(element_type) = &selector.element_type
                && !matches_type(node, element_type)
            {
                return false;
            }
            true
        })
        .map(|(index, _)| index)
        .collect();

    match matches.as_slice() {
        [] => Err(AxError::target_missing(format!(
            "No visible, enabled accessibility element matched {}.",
            describe(selector)
        ))),
        [index] => Ok(*index),
        many => Err(AxError::target_ambiguous(format!(
            "{} visible, enabled elements matched {}; narrow the selector.",
            many.len(),
            describe(selector)
        ))),
    }
}

fn matches_type(node: &AxNode, element_type: &str) -> bool {
    let expected = element_type.trim();
    node.role.eq_ignore_ascii_case(expected)
        || node.role_raw.eq_ignore_ascii_case(expected)
        || strip_ax_prefix(&node.role_raw).eq_ignore_ascii_case(expected)
}

fn describe(selector: &TargetSelector) -> String {
    let mut parts = Vec::new();
    if let Some(label) = &selector.label {
        parts.push(format!("label {label:?}"));
    }
    if let Some(identifier) = &selector.identifier {
        parts.push(format!("id {identifier:?}"));
    }
    if let Some(element_type) = &selector.element_type {
        parts.push(format!("type {element_type:?}"));
    }
    parts.join(", ")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::display::Rect;

    fn node(role: &str, label: Option<&str>, identifier: Option<&str>, enabled: bool) -> AxNode {
        crate::model::build_node(
            role.into(),
            label.map(str::to_owned),
            None,
            identifier.map(str::to_owned),
            None,
            None,
            None,
            None,
            Rect::new(0.0, 0.0, 100.0, 40.0),
            enabled,
            false,
            false,
            1,
            None,
            Vec::new(),
        )
    }

    fn selector(label: &str) -> TargetSelector {
        TargetSelector {
            label: Some(label.into()),
            ..TargetSelector::default()
        }
    }

    #[test]
    fn one_exact_match_wins() {
        let nodes = vec![
            node("AXButton", Some("Settings"), Some("settings"), true),
            node("AXButton", Some("Safari"), Some("safari"), true),
        ];
        assert_eq!(select(&nodes, &selector("Settings")).unwrap(), 0);
    }

    #[test]
    fn missing_and_ambiguous_are_distinct() {
        let nodes = vec![
            node("AXButton", Some("Settings"), None, true),
            node("AXButton", Some("Settings"), None, true),
        ];
        assert_eq!(
            select(&nodes, &selector("Settings")).unwrap_err().code,
            "targetAmbiguous"
        );
        assert_eq!(
            select(&nodes, &selector("Nope")).unwrap_err().code,
            "targetMissing"
        );
    }

    #[test]
    fn disabled_and_hidden_matches_do_not_count() {
        let mut hidden = node("AXButton", Some("Settings"), None, true);
        hidden.hidden = true;
        let nodes = vec![
            hidden,
            node("AXButton", Some("Settings"), None, false),
            node("AXButton", Some("Settings"), None, true),
        ];
        assert_eq!(select(&nodes, &selector("Settings")).unwrap(), 2);
    }

    #[test]
    fn element_type_narrows_by_raw_or_normalized_role() {
        let nodes = vec![
            node("AXButton", Some("Search"), None, true),
            node("AXTextField", Some("Search"), None, true),
        ];
        let mut target = selector("Search");
        target.element_type = Some("text-field".into());
        assert_eq!(select(&nodes, &target).unwrap(), 1);
    }

    #[test]
    fn identifier_is_exact() {
        let nodes = vec![node("AXButton", Some("Settings"), Some("settings"), true)];
        let target = TargetSelector {
            identifier: Some("settings".into()),
            ..TargetSelector::default()
        };
        assert_eq!(select(&nodes, &target).unwrap(), 0);
    }
}
