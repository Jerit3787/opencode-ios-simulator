//! Output geometry for the main display.
//!
//! FBSimulatorControl's scale factor produced 604x1312 for a 1206x2622
//! surface at scale 0.5, so it rounds each scaled dimension *up* to the next
//! even number. H.264 4:2:0 requires even dimensions; keep that exact rule so
//! the pane's resolution does not change when switching helpers.

/// Largest accepted native dimension. Larger values indicate a corrupt probe.
pub const MAX_DIMENSION: usize = 16_384;

/// Scale a native pixel size to an even H.264 frame size.
///
/// Returns `None` for a zero, absurdly large, or non-finite scale.
pub fn scaled_dimensions(width: usize, height: usize, scale: f64) -> Option<(u32, u32)> {
    if width == 0
        || height == 0
        || width > MAX_DIMENSION
        || height > MAX_DIMENSION
        || !scale.is_finite()
        || scale <= 0.0
    {
        return None;
    }
    let scaled_width = even_ceil(width as f64 * scale)?;
    let scaled_height = even_ceil(height as f64 * scale)?;
    Some((scaled_width, scaled_height))
}

fn even_ceil(value: f64) -> Option<u32> {
    let rounded = (value / 2.0).ceil() * 2.0;
    if !rounded.is_finite() || rounded < 2.0 || rounded > MAX_DIMENSION as f64 {
        return None;
    }
    Some(rounded as u32)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_the_swift_output_at_half_scale() {
        assert_eq!(scaled_dimensions(1206, 2622, 0.5), Some((604, 1312)));
        assert_eq!(scaled_dimensions(1206, 2622, 0.25), Some((302, 656)));
        assert_eq!(scaled_dimensions(1206, 2622, 1.0), Some((1206, 2622)));
    }

    #[test]
    fn rounds_up_to_even_dimensions() {
        assert_eq!(scaled_dimensions(1206, 2622, 1.0), Some((1206, 2622)));
        assert_eq!(scaled_dimensions(1179, 2556, 0.5), Some((590, 1278)));
        assert_eq!(scaled_dimensions(1179, 2556, 0.25), Some((296, 640)));
    }

    #[test]
    fn rejects_invalid_geometry() {
        assert_eq!(scaled_dimensions(0, 100, 0.5), None);
        assert_eq!(scaled_dimensions(100, 0, 0.5), None);
        assert_eq!(scaled_dimensions(100, 100, 0.0), None);
        assert_eq!(scaled_dimensions(100, 100, f64::NAN), None);
        assert_eq!(scaled_dimensions(100, 100, f64::INFINITY), None);
        assert_eq!(scaled_dimensions(MAX_DIMENSION + 1, 100, 0.5), None);
    }
}
