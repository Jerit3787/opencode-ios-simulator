use serde_json::{Map, Value};

use crate::error::ProtocolError;
use crate::geometry::Point;

/// A parsed JSONL request. `fields` keeps the original object so operation
/// parsers and future extensions do not need a second deserialization pass.
#[derive(Debug, Clone, PartialEq)]
pub struct RawRequest {
    pub id: u64,
    pub op: String,
    pub fields: Map<String, Value>,
}

impl RawRequest {
    pub fn parse(line: &str) -> Result<Self, ProtocolError> {
        if line.len() > crate::DEFAULT_MAX_LINE_BYTES {
            return Err(ProtocolError::TooLarge(crate::DEFAULT_MAX_LINE_BYTES));
        }
        let value: Value = serde_json::from_str(line)
            .map_err(|error| ProtocolError::InvalidJson(error.to_string()))?;
        let Value::Object(fields) = value else {
            return Err(ProtocolError::InvalidJson(
                "request must be a JSON object".into(),
            ));
        };
        let id = fields
            .get("id")
            .and_then(Value::as_u64)
            .ok_or(ProtocolError::MissingId)?;
        let op = fields
            .get("op")
            .and_then(Value::as_str)
            .map(str::to_owned)
            .ok_or(ProtocolError::MissingOp)?;
        Ok(Self { id, op, fields })
    }

    pub fn operation(&self) -> Result<Operation, ProtocolError> {
        Operation::from_request(self)
    }

    fn number(&self, key: &str) -> Result<f64, ProtocolError> {
        number_in(&self.fields, key, &self.op)
    }

    fn optional_number(&self, key: &str) -> Result<Option<f64>, ProtocolError> {
        optional_number_in(&self.fields, key, &self.op)
    }

    fn u32_field(&self, key: &str) -> Result<u32, ProtocolError> {
        u32_in(&self.fields, key, &self.op)
    }

    fn optional_u32(&self, key: &str) -> Result<Option<u32>, ProtocolError> {
        match self.optional_number(key)? {
            Some(value) => Ok(Some(to_u32(value, key, &self.op)?)),
            None => Ok(None),
        }
    }

    fn bool_field(&self, key: &str) -> Result<bool, ProtocolError> {
        self.fields
            .get(key)
            .and_then(Value::as_bool)
            .ok_or_else(|| ProtocolError::InvalidField(format!("{} needs {key}", self.op)))
    }

    fn string_field(&self, key: &str) -> Result<String, ProtocolError> {
        self.fields
            .get(key)
            .and_then(Value::as_str)
            .map(str::to_owned)
            .ok_or_else(|| ProtocolError::InvalidField(format!("{} needs {key}", self.op)))
    }

    fn optional_string(&self, key: &str) -> Result<Option<String>, ProtocolError> {
        match self.fields.get(key) {
            None | Some(Value::Null) => Ok(None),
            Some(Value::String(value)) => Ok(Some(value.clone())),
            Some(_) => Err(ProtocolError::InvalidField(format!(
                "{} needs a string {key}",
                self.op
            ))),
        }
    }

    fn point(&self) -> Result<Point, ProtocolError> {
        Ok(Point::new(self.number("x")?, self.number("y")?))
    }

    fn points(&self, two_finger: bool) -> Result<Vec<PathSample>, ProtocolError> {
        let values = self
            .fields
            .get("points")
            .and_then(Value::as_array)
            .ok_or_else(|| ProtocolError::InvalidField(format!("{} needs points", self.op)))?;
        if values.len() < 2 {
            return Err(ProtocolError::InvalidField(format!(
                "{} needs at least two points",
                self.op
            )));
        }

        let mut samples = Vec::with_capacity(values.len());
        let mut total_delay = 0.0;
        for (index, value) in values.iter().enumerate() {
            let object = value.as_object().ok_or_else(|| {
                ProtocolError::InvalidField(format!("{} points need objects", self.op))
            })?;
            let mut dt_ms = optional_number_in(object, "dt_ms", &self.op)?.unwrap_or(0.0);
            if !dt_ms.is_finite() {
                return Err(ProtocolError::InvalidField(format!(
                    "{} needs a finite dt_ms",
                    self.op
                )));
            }
            dt_ms = dt_ms.clamp(0.0, crate::MAX_TOUCH_STEP_MS);
            if index > 0 {
                total_delay += dt_ms;
                if total_delay > crate::MAX_TOUCH_PATH_MS {
                    return Err(ProtocolError::InvalidField(
                        "touch path is longer than 30 seconds".into(),
                    ));
                }
            }

            let sample = if two_finger {
                PathSample {
                    point: Point::new(
                        number_in(object, "x1", &self.op)?,
                        number_in(object, "y1", &self.op)?,
                    ),
                    second: Some(Point::new(
                        number_in(object, "x2", &self.op)?,
                        number_in(object, "y2", &self.op)?,
                    )),
                    dt_ms,
                }
            } else {
                PathSample {
                    point: Point::new(
                        number_in(object, "x", &self.op)?,
                        number_in(object, "y", &self.op)?,
                    ),
                    second: None,
                    dt_ms,
                }
            };
            samples.push(sample);
        }
        Ok(samples)
    }
}

fn number_in(map: &Map<String, Value>, key: &str, context: &str) -> Result<f64, ProtocolError> {
    let value = map
        .get(key)
        .ok_or_else(|| ProtocolError::InvalidField(format!("{context} needs {key}")))?;
    let number = value
        .as_f64()
        .ok_or_else(|| ProtocolError::InvalidField(format!("{context} needs numeric {key}")))?;
    if !number.is_finite() {
        return Err(ProtocolError::InvalidField(format!(
            "{context} needs finite {key}"
        )));
    }
    Ok(number)
}

fn optional_number_in(
    map: &Map<String, Value>,
    key: &str,
    context: &str,
) -> Result<Option<f64>, ProtocolError> {
    match map.get(key) {
        None | Some(Value::Null) => Ok(None),
        Some(_) => number_in(map, key, context).map(Some),
    }
}

fn u32_in(map: &Map<String, Value>, key: &str, context: &str) -> Result<u32, ProtocolError> {
    to_u32(number_in(map, key, context)?, key, context)
}

fn to_u32(value: f64, key: &str, context: &str) -> Result<u32, ProtocolError> {
    if value < 0.0 || value > f64::from(u32::MAX) || value.fract() != 0.0 {
        return Err(ProtocolError::InvalidField(format!(
            "{context} needs an unsigned integer {key}"
        )));
    }
    Ok(value as u32)
}

#[derive(Debug, Clone, PartialEq)]
pub enum Operation {
    Hello {
        protocol: u32,
        client: Option<String>,
    },
    Ping,
    Tap {
        x: f64,
        y: f64,
        duration: Option<f64>,
    },
    Swipe {
        x1: f64,
        y1: f64,
        x2: f64,
        y2: f64,
        duration: f64,
    },
    Touch {
        x: f64,
        y: f64,
        phase: TouchPhase,
    },
    TouchDown {
        x: f64,
        y: f64,
    },
    TouchMove {
        x: f64,
        y: f64,
    },
    TouchUp {
        point: Option<Point>,
    },
    TouchPath {
        points: Vec<PathSample>,
        two_finger: bool,
    },
    Button {
        button: Button,
    },
    Volume {
        direction: VolumeDirection,
    },
    Key {
        keycode: u32,
    },
    KeyCombo {
        modifiers: Vec<u32>,
        keycode: u32,
    },
    Orientation {
        orientation: Orientation,
    },
    Keyboard {
        enabled: bool,
    },
    SlowAnimations {
        enabled: bool,
    },
    Posture,
    SetPosture {
        degrees: f64,
    },
}

impl Operation {
    fn from_request(request: &RawRequest) -> Result<Self, ProtocolError> {
        match request.op.as_str() {
            "hello" => Ok(Self::Hello {
                protocol: request
                    .optional_u32("protocol")?
                    .unwrap_or(crate::PROTOCOL_VERSION),
                client: request.optional_string("client")?,
            }),
            "ping" => Ok(Self::Ping),
            "tap" => Ok(Self::Tap {
                x: request.number("x")?,
                y: request.number("y")?,
                duration: request
                    .optional_number("duration")?
                    .filter(|duration| *duration > 0.0),
            }),
            "swipe" => Ok(Self::Swipe {
                x1: request.number("x1")?,
                y1: request.number("y1")?,
                x2: request.number("x2")?,
                y2: request.number("y2")?,
                duration: request
                    .optional_number("duration")?
                    .unwrap_or(crate::DEFAULT_SWIPE_DURATION)
                    .max(0.0),
            }),
            "touch" => {
                let phase = match request.optional_string("phase")?.as_deref() {
                    Some("down") => TouchPhase::Down,
                    _ => TouchPhase::Up,
                };
                Ok(Self::Touch {
                    x: request.number("x")?,
                    y: request.number("y")?,
                    phase,
                })
            }
            "touchDown" => {
                let point = request.point()?;
                Ok(Self::TouchDown {
                    x: point.x,
                    y: point.y,
                })
            }
            "touchMove" => {
                let point = request.point()?;
                Ok(Self::TouchMove {
                    x: point.x,
                    y: point.y,
                })
            }
            "touchUp" => {
                let point = match (request.optional_number("x")?, request.optional_number("y")?) {
                    (Some(x), Some(y)) => Some(Point::new(x, y)),
                    _ => None,
                };
                Ok(Self::TouchUp { point })
            }
            "touchPath" => Ok(Self::TouchPath {
                points: request.points(false)?,
                two_finger: false,
            }),
            "touch2Path" => Ok(Self::TouchPath {
                points: request.points(true)?,
                two_finger: true,
            }),
            "button" => {
                let name = request.string_field("button")?;
                let button = Button::parse(&name)
                    .ok_or_else(|| ProtocolError::InvalidField(format!("unknown button {name}")))?;
                Ok(Self::Button { button })
            }
            "volume" => {
                let direction = VolumeDirection::parse(&request.string_field("direction")?)
                    .ok_or_else(|| ProtocolError::InvalidField("volume needs up or down".into()))?;
                Ok(Self::Volume { direction })
            }
            "key" => Ok(Self::Key {
                keycode: request.u32_field("keycode")?,
            }),
            "keyCombo" => {
                let modifiers = match request.fields.get("modifiers") {
                    None | Some(Value::Null) => Vec::new(),
                    Some(Value::Array(values)) => values
                        .iter()
                        .map(|value| {
                            let number = value.as_f64().ok_or_else(|| {
                                ProtocolError::InvalidField(
                                    "keyCombo needs numeric modifiers".into(),
                                )
                            })?;
                            to_u32(number, "modifier", &request.op)
                        })
                        .collect::<Result<Vec<_>, _>>()?,
                    Some(_) => {
                        return Err(ProtocolError::InvalidField(
                            "keyCombo needs an array of modifiers".into(),
                        ));
                    }
                };
                Ok(Self::KeyCombo {
                    modifiers,
                    keycode: request.u32_field("keycode")?,
                })
            }
            "orientation" => {
                let name = request.string_field("orientation")?;
                let orientation = Orientation::parse(&name).ok_or_else(|| {
                    ProtocolError::InvalidField(format!("unknown orientation {name}"))
                })?;
                Ok(Self::Orientation { orientation })
            }
            "keyboard" => Ok(Self::Keyboard {
                enabled: request.bool_field("enabled")?,
            }),
            "slowAnimations" => Ok(Self::SlowAnimations {
                enabled: request.bool_field("enabled")?,
            }),
            "posture" => Ok(Self::Posture),
            "setPosture" => Ok(Self::SetPosture {
                degrees: request.number("degrees")?,
            }),
            other => Err(ProtocolError::UnknownOp(other.to_owned())),
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct PathSample {
    pub point: Point,
    /// Present for `touch2Path`; the second finger's point.
    pub second: Option<Point>,
    pub dt_ms: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TouchPhase {
    Down,
    Up,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Button {
    Home,
    Lock,
    Siri,
    SideButton,
    ApplePay,
}

impl Button {
    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "home" => Some(Self::Home),
            "lock" => Some(Self::Lock),
            "siri" => Some(Self::Siri),
            "side-button" => Some(Self::SideButton),
            "apple-pay" => Some(Self::ApplePay),
            _ => None,
        }
    }

    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Home => "home",
            Self::Lock => "lock",
            Self::Siri => "siri",
            Self::SideButton => "side-button",
            Self::ApplePay => "apple-pay",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum VolumeDirection {
    Up,
    Down,
}

impl VolumeDirection {
    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "up" => Some(Self::Up),
            "down" => Some(Self::Down),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Orientation {
    Portrait,
    PortraitUpsideDown,
    LandscapeLeft,
    LandscapeRight,
}

impl Orientation {
    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "portrait" => Some(Self::Portrait),
            "portraitUpsideDown" => Some(Self::PortraitUpsideDown),
            "landscapeLeft" => Some(Self::LandscapeLeft),
            "landscapeRight" => Some(Self::LandscapeRight),
            _ => None,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn raw(line: &str) -> RawRequest {
        RawRequest::parse(line).unwrap()
    }

    #[test]
    fn parses_a_tap() {
        assert_eq!(
            raw(r#"{"id":1,"op":"tap","x":10,"y":20,"duration":0.5}"#)
                .operation()
                .unwrap(),
            Operation::Tap {
                x: 10.0,
                y: 20.0,
                duration: Some(0.5)
            }
        );
        assert_eq!(
            raw(r#"{"id":2,"op":"tap","x":1,"y":2,"duration":0}"#)
                .operation()
                .unwrap(),
            Operation::Tap {
                x: 1.0,
                y: 2.0,
                duration: None
            }
        );
    }

    #[test]
    fn swipe_defaults_to_point_three_seconds() {
        assert_eq!(
            raw(r#"{"id":1,"op":"swipe","x1":0,"y1":0,"x2":10,"y2":10}"#)
                .operation()
                .unwrap(),
            Operation::Swipe {
                x1: 0.0,
                y1: 0.0,
                x2: 10.0,
                y2: 10.0,
                duration: crate::DEFAULT_SWIPE_DURATION
            }
        );
    }

    #[test]
    fn parses_single_and_two_finger_paths() {
        let single =
            raw(r#"{"id":1,"op":"touchPath","points":[{"x":0,"y":0},{"x":1,"y":1,"dt_ms":16}]}"#)
                .operation()
                .unwrap();
        assert_eq!(
            single,
            Operation::TouchPath {
                points: vec![
                    PathSample {
                        point: Point::new(0.0, 0.0),
                        second: None,
                        dt_ms: 0.0
                    },
                    PathSample {
                        point: Point::new(1.0, 1.0),
                        second: None,
                        dt_ms: 16.0
                    }
                ],
                two_finger: false
            }
        );

        let two = raw(
            r#"{"id":1,"op":"touch2Path","points":[{"x1":0,"y1":0,"x2":1,"y2":1},{"x1":2,"y1":2,"x2":3,"y2":3,"dt_ms":9000}]}"#,
        )
        .operation()
        .unwrap();
        let Operation::TouchPath { points, two_finger } = two else {
            panic!("expected a touch path")
        };
        assert!(two_finger);
        assert_eq!(points[0].second, Some(Point::new(1.0, 1.0)));
        assert_eq!(points[1].dt_ms, crate::MAX_TOUCH_STEP_MS);
    }

    #[test]
    fn rejects_paths_longer_than_thirty_seconds() {
        let mut points = String::new();
        for index in 0..40 {
            if index > 0 {
                points.push(',');
            }
            points.push_str(r#"{"x":0,"y":0,"dt_ms":1000}"#);
        }
        let line = format!(r#"{{"id":1,"op":"touchPath","points":[{points}]}}"#);
        assert!(matches!(
            raw(&line).operation().unwrap_err(),
            ProtocolError::InvalidField(_)
        ));
    }

    #[test]
    fn parses_buttons_and_orientations() {
        for (name, button) in [
            ("home", Button::Home),
            ("lock", Button::Lock),
            ("siri", Button::Siri),
            ("side-button", Button::SideButton),
            ("apple-pay", Button::ApplePay),
        ] {
            let line = format!(r#"{{"id":1,"op":"button","button":"{name}"}}"#);
            assert_eq!(
                raw(&line).operation().unwrap(),
                Operation::Button { button }
            );
        }
        assert_eq!(
            raw(r#"{"id":1,"op":"orientation","orientation":"landscapeLeft"}"#)
                .operation()
                .unwrap(),
            Operation::Orientation {
                orientation: Orientation::LandscapeLeft
            }
        );
    }

    #[test]
    fn touch_up_coordinates_are_optional() {
        assert_eq!(
            raw(r#"{"id":1,"op":"touchUp"}"#).operation().unwrap(),
            Operation::TouchUp { point: None }
        );
        assert_eq!(
            raw(r#"{"id":1,"op":"touchUp","x":4,"y":5}"#)
                .operation()
                .unwrap(),
            Operation::TouchUp {
                point: Some(Point::new(4.0, 5.0))
            }
        );
    }

    #[test]
    fn rejects_bad_requests() {
        assert_eq!(
            RawRequest::parse(r#"{"op":"ping"}"#).unwrap_err(),
            ProtocolError::MissingId
        );
        assert_eq!(
            RawRequest::parse(r#"{"id":1}"#).unwrap_err(),
            ProtocolError::MissingOp
        );
        assert_eq!(
            RawRequest::parse("not json").unwrap_err().code(),
            "invalid_json"
        );
        assert_eq!(
            raw(r#"{"id":1,"op":"nope"}"#).operation().unwrap_err(),
            ProtocolError::UnknownOp("nope".into())
        );
        assert!(matches!(
            raw(r#"{"id":1,"op":"tap","x":1}"#).operation().unwrap_err(),
            ProtocolError::InvalidField(_)
        ));
        assert!(matches!(
            raw(r#"{"id":1,"op":"button","button":"volume"}"#)
                .operation()
                .unwrap_err(),
            ProtocolError::InvalidField(_)
        ));
    }

    #[test]
    fn hello_defaults_to_the_current_protocol() {
        assert_eq!(
            raw(r#"{"id":1,"op":"hello"}"#).operation().unwrap(),
            Operation::Hello {
                protocol: crate::PROTOCOL_VERSION,
                client: None
            }
        );
    }
}
