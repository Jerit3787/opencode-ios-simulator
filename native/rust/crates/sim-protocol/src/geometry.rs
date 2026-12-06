use serde::{Deserialize, Serialize};

/// A point in device points, matching the coordinates the TypeScript tool
/// already sends.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Point {
    pub x: f64,
    pub y: f64,
}

impl Point {
    pub const fn new(x: f64, y: f64) -> Self {
        Self { x, y }
    }

    pub fn is_finite(self) -> bool {
        self.x.is_finite() && self.y.is_finite()
    }

    /// Clamp to the top-left normalized coordinate space.
    pub fn clamp_unit(self) -> Self {
        Self {
            x: self.x.clamp(0.0, 1.0),
            y: self.y.clamp(0.0, 1.0),
        }
    }

    pub fn lerp(self, other: Self, t: f64) -> Self {
        Self {
            x: self.x + (other.x - self.x) * t,
            y: self.y + (other.y - self.y) * t,
        }
    }
}

/// The simulator's main-screen pixel dimensions.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Size {
    pub width: f64,
    pub height: f64,
}

impl Size {
    pub const fn new(width: f64, height: f64) -> Self {
        Self { width, height }
    }

    pub fn is_valid(self) -> bool {
        self.width.is_finite() && self.height.is_finite() && self.width > 0.0 && self.height > 0.0
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct TimedPoint {
    pub point: Point,
    /// Delay before this sample is sent. The first sample always has 0.
    pub dt_ms: u64,
}

/// Convert device points to the normalized `0...1` coordinates DTUHID expects.
///
/// FBSimulatorControl uses `point * mainScreenScale / mainScreenSize`, where
/// `mainScreenSize` is the device type's pixel size. Keep the same formula.
pub fn normalize(point: Point, screen: Size, scale: f64) -> Option<Point> {
    if !point.is_finite() || !screen.is_valid() || !scale.is_finite() || scale <= 0.0 {
        return None;
    }
    Some(
        Point {
            x: point.x * scale / screen.width,
            y: point.y * scale / screen.height,
        }
        .clamp_unit(),
    )
}

/// Build the samples for a swipe. `delta` is the maximum distance between
/// samples in device points, matching FBSimulatorControl's default of 10.
pub fn swipe_points(start: Point, end: Point, delta: f64, duration: f64) -> Vec<TimedPoint> {
    if !start.is_finite() || !end.is_finite() {
        return Vec::new();
    }
    let duration = if duration.is_finite() {
        duration.max(0.0)
    } else {
        0.0
    };
    let delta = if delta.is_finite() && delta > 0.0 {
        delta
    } else {
        crate::DEFAULT_SWIPE_DELTA
    };

    let distance = ((end.x - start.x).powi(2) + (end.y - start.y).powi(2)).sqrt();
    let steps = if distance == 0.0 {
        1
    } else {
        (distance / delta).ceil().max(1.0) as u32
    };
    let step_ms = (duration * 1_000.0) / f64::from(steps);

    (0..=steps)
        .map(|index| {
            let t = f64::from(index) / f64::from(steps);
            TimedPoint {
                point: start.lerp(end, t),
                dt_ms: if index == 0 {
                    0
                } else {
                    step_ms.round() as u64
                },
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_with_the_device_scale() {
        let point = normalize(Point::new(393.0, 852.0), Size::new(1179.0, 2556.0), 3.0).unwrap();
        assert!((point.x - 1.0).abs() < 1e-9);
        assert!((point.y - 1.0).abs() < 1e-9);

        let middle = normalize(Point::new(196.5, 426.0), Size::new(1179.0, 2556.0), 3.0).unwrap();
        assert!((middle.x - 0.5).abs() < 1e-9);
        assert!((middle.y - 0.5).abs() < 1e-9);
    }

    #[test]
    fn clamps_to_the_unit_square() {
        let point = normalize(Point::new(-40.0, 900.0), Size::new(1179.0, 2556.0), 3.0).unwrap();
        assert_eq!(point, Point::new(0.0, 1.0));
    }

    #[test]
    fn rejects_invalid_geometry() {
        assert_eq!(
            normalize(Point::new(1.0, 2.0), Size::new(0.0, 1.0), 3.0),
            None
        );
        assert_eq!(
            normalize(Point::new(1.0, 2.0), Size::new(10.0, 10.0), 0.0),
            None
        );
        assert_eq!(
            normalize(Point::new(f64::NAN, 2.0), Size::new(10.0, 10.0), 3.0),
            None
        );
    }

    #[test]
    fn swipe_samples_follow_the_delta() {
        let points = swipe_points(Point::new(0.0, 0.0), Point::new(100.0, 0.0), 10.0, 0.3);
        assert_eq!(points.len(), 11);
        assert_eq!(points.first().unwrap().point, Point::new(0.0, 0.0));
        assert_eq!(points.last().unwrap().point, Point::new(100.0, 0.0));
        assert_eq!(points[0].dt_ms, 0);
        assert!(points[1].dt_ms > 0);
        assert!(
            points
                .windows(2)
                .all(|pair| pair[0].point.x <= pair[1].point.x)
        );
    }

    #[test]
    fn swipe_handles_zero_distance_and_duration() {
        let points = swipe_points(Point::new(5.0, 5.0), Point::new(5.0, 5.0), 10.0, 0.0);
        assert_eq!(points.len(), 2);
        assert!(points.iter().all(|sample| sample.dt_ms == 0));

        let short = swipe_points(Point::new(0.0, 0.0), Point::new(3.0, 0.0), 10.0, 0.3);
        assert_eq!(short.len(), 2);
    }
}
