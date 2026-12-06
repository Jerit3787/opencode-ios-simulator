//! `eN` refs are preorder indices (`e1` is index 0), exactly like AXe.

pub fn ref_for(index: usize) -> String {
    format!("e{}", index + 1)
}

/// Parse an exact `eN` ref. `e0`, `e01`, `E1`, and `e-1` are invalid.
pub fn parse_ref(value: &str) -> Option<usize> {
    let digits = value.strip_prefix('e')?;
    if digits.is_empty() || digits.starts_with('0') || !digits.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    let number: usize = digits.parse().ok()?;
    number.checked_sub(1)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn refs_are_one_based_preorder_indices() {
        assert_eq!(ref_for(0), "e1");
        assert_eq!(ref_for(122), "e123");
        assert_eq!(parse_ref("e1"), Some(0));
        assert_eq!(parse_ref("e123"), Some(122));
    }

    #[test]
    fn malformed_refs_are_rejected() {
        for value in ["", "e", "e0", "e01", "E1", "x1", "e-1", "e1x"] {
            assert_eq!(parse_ref(value), None, "{value}");
        }
    }
}
