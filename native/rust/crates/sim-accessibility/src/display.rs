//! Display context and the one coordinate contract shared by tree frames,
//! snapshots, and input.

use serde::{Deserialize, Serialize};
use sim_protocol::geometry::Point;

/// A logical-point rectangle in the guest's current orientation.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

impl Rect {
    pub const fn new(x: f64, y: f64, width: f64, height: f64) -> Self {
        Self {
            x,
            y,
            width,
            height,
        }
    }

    pub fn center(self) -> Point {
        Point::new(
            round2(self.x + self.width / 2.0),
            round2(self.y + self.height / 2.0),
        )
    }

    pub fn is_visible(self) -> bool {
        self.width.is_finite() && self.height.is_finite() && self.width > 0.0 && self.height > 0.0
    }

    pub fn rounded(self) -> Self {
        Self {
            x: round2(self.x),
            y: round2(self.y),
            width: round2(self.width),
            height: round2(self.height),
        }
    }

    pub fn roughly_equals(self, other: Self, tolerance: f64) -> bool {
        (self.x - other.x).abs() <= tolerance
            && (self.y - other.y).abs() <= tolerance
            && (self.width - other.width).abs() <= tolerance
            && (self.height - other.height).abs() <= tolerance
    }

    /// AXe's `AXFrame` string, e.g. `{{0, 0}, {402, 874}}`.
    pub fn ax_frame_string(self) -> String {
        format!(
            "{{{{{}, {}}}, {{{}, {}}}}}",
            trim_number(self.x),
            trim_number(self.y),
            trim_number(self.width),
            trim_number(self.height)
        )
    }
}

fn trim_number(value: f64) -> String {
    if (value - value.round()).abs() < 1e-9 {
        format!("{}", value.round() as i64)
    } else {
        format!("{value:.2}")
    }
}

pub fn round2(value: f64) -> f64 {
    (value * 100.0).round() / 100.0
}

/// The display facts every snapshot carries. The first slice always uses
/// screen id 1 and portrait; the transforms are implemented and tested so
/// rotation can be added without changing the wire shape.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DisplayContext {
    pub boot_id: String,
    pub screen_id: u32,
    pub screen_uuid: String,
    pub logical_width: f64,
    pub logical_height: f64,
    pub rotation_degrees: u16,
    pub native_pixel_width: f64,
    pub native_pixel_height: f64,
    pub scale: f64,
    pub pose_revision: String,
}

impl DisplayContext {
    pub fn new(
        boot_id: impl Into<String>,
        screen_uuid: impl Into<String>,
        logical_width: f64,
        logical_height: f64,
        scale: f64,
    ) -> Self {
        let (native_pixel_width, native_pixel_height) = if scale.is_finite() && scale > 0.0 {
            (logical_width * scale, logical_height * scale)
        } else {
            (logical_width, logical_height)
        };
        Self {
            boot_id: boot_id.into(),
            screen_id: 1,
            screen_uuid: screen_uuid.into(),
            logical_width,
            logical_height,
            rotation_degrees: 0,
            native_pixel_width,
            native_pixel_height,
            scale,
            pose_revision: "0".into(),
        }
    }

    pub fn is_valid(&self) -> bool {
        self.logical_width.is_finite()
            && self.logical_height.is_finite()
            && self.logical_width > 0.0
            && self.logical_height > 0.0
            && self.scale.is_finite()
            && self.scale > 0.0
            && matches!(self.rotation_degrees, 0 | 90 | 180 | 270)
    }

    /// AXe's compact `screen` array: display id, width, height, rotation.
    pub fn screen_array(&self) -> Vec<f64> {
        vec![
            f64::from(self.screen_id),
            round2(self.logical_width),
            round2(self.logical_height),
            f64::from(self.rotation_degrees),
        ]
    }

    /// Native panel coordinates to oriented logical points. Matches AXe's
    /// `FBAXPanelFrameTransform` for 90°/270°.
    pub fn native_to_logical(&self, point: Point) -> Point {
        let x = point.x;
        let y = point.y;
        let width = self.native_pixel_width / self.scale;
        let height = self.native_pixel_height / self.scale;
        match self.rotation_degrees {
            90 => Point::new(round2(height - y), round2(x)),
            180 => Point::new(round2(width - x), round2(height - y)),
            270 => Point::new(round2(y), round2(width - x)),
            _ => Point::new(round2(x), round2(y)),
        }
    }

    /// Oriented logical points to native panel coordinates.
    pub fn logical_to_native(&self, point: Point) -> Point {
        let x = point.x;
        let y = point.y;
        let width = self.native_pixel_width / self.scale;
        let height = self.native_pixel_height / self.scale;
        match self.rotation_degrees {
            90 => Point::new(round2(y), round2(height - x)),
            180 => Point::new(round2(width - x), round2(height - y)),
            270 => Point::new(round2(width - y), round2(x)),
            _ => Point::new(round2(x), round2(y)),
        }
    }

    pub fn native_rect_to_logical(&self, rect: Rect) -> Rect {
        let a = self.native_to_logical(Point::new(rect.x, rect.y));
        let b = self.native_to_logical(Point::new(rect.x + rect.width, rect.y + rect.height));
        Rect::new(
            a.x.min(b.x),
            a.y.min(b.y),
            (a.x - b.x).abs(),
            (a.y - b.y).abs(),
        )
        .rounded()
    }

    pub fn clamp_point(&self, point: Point) -> Point {
        Point::new(
            round2(point.x.clamp(0.0, self.logical_width.max(0.0))),
            round2(point.y.clamp(0.0, self.logical_height.max(0.0))),
        )
    }
}

/// The point HID input should use for a node. Switches activate near the right
/// edge, matching AXe; everything else uses the rounded center.
pub fn activation_point(role: &str, frame: Rect) -> Point {
    let center = frame.center();
    if (role.eq_ignore_ascii_case("switch")
        || role.eq_ignore_ascii_case("AXSwitch")
        || role.eq_ignore_ascii_case("toggle"))
        && frame.width >= 52.0
    {
        return Point::new(round2(frame.x + frame.width - 52.0), center.y);
    }
    center
}

#[cfg(test)]
mod tests {
    use super::*;

    fn context(rotation: u16) -> DisplayContext {
        let mut context = DisplayContext::new("boot", "screen", 402.0, 874.0, 3.0);
        context.rotation_degrees = rotation;
        context
    }

    #[test]
    fn zero_rotation_is_identity() {
        let context = context(0);
        assert_eq!(
            context.native_to_logical(Point::new(10.0, 20.0)),
            Point::new(10.0, 20.0)
        );
        assert_eq!(
            context.logical_to_native(Point::new(10.0, 20.0)),
            Point::new(10.0, 20.0)
        );
    }

    #[test]
    fn ninety_degree_transforms_round_trip() {
        let context = context(90);
        let point = Point::new(10.0, 20.0);
        assert_eq!(context.native_to_logical(point), Point::new(854.0, 10.0));
        assert_eq!(
            context.logical_to_native(context.native_to_logical(point)),
            point
        );
    }

    #[test]
    fn one_eighty_and_two_seventy_round_trip() {
        for rotation in [180, 270] {
            let context = context(rotation);
            let point = Point::new(17.0, 29.0);
            assert_eq!(
                context.logical_to_native(context.native_to_logical(point)),
                point,
                "rotation {rotation}"
            );
        }
    }

    #[test]
    fn rect_transform_swaps_dimensions_at_quarter_turns() {
        let context = context(90);
        let rect = context.native_rect_to_logical(Rect::new(0.0, 0.0, 40.0, 80.0));
        assert_eq!(rect.width, 80.0);
        assert_eq!(rect.height, 40.0);
    }

    #[test]
    fn switches_activate_at_the_right_side() {
        let frame = Rect::new(100.0, 200.0, 100.0, 40.0);
        assert_eq!(
            activation_point("AXSwitch", frame),
            Point::new(148.0, 220.0)
        );
        assert_eq!(
            activation_point("AXButton", frame),
            Point::new(150.0, 220.0)
        );
    }

    #[test]
    fn narrow_switches_fall_back_to_the_center() {
        let frame = Rect::new(10.0, 20.0, 40.0, 20.0);
        assert_eq!(activation_point("switch", frame), Point::new(30.0, 30.0));
    }

    #[test]
    fn frame_string_matches_axe() {
        assert_eq!(
            Rect::new(0.0, 0.0, 402.0, 874.0).ax_frame_string(),
            "{{0, 0}, {402, 874}}"
        );
        assert_eq!(
            Rect::new(1.5, 2.25, 10.0, 20.0).ax_frame_string(),
            "{{1.50, 2.25}, {10, 20}}"
        );
    }
}
