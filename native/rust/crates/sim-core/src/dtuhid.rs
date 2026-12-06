use std::ffi::CString;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread::sleep;
use std::time::Duration;

use sim_protocol::contact::DigitizerEventType;
use sim_protocol::geometry::{Point, Size, normalize};
use sim_xpc::{XpcConnection, XpcDictionary, XpcObject};

use crate::device::Device;
use crate::error::CoreError;

pub const USAGE_PAGE_CONSUMER: u64 = 0x0C;
pub const HOME_USAGE: u64 = 0x40;
pub const LOCK_SIDE_USAGE: u64 = 0x30;
pub const SIRI_USAGE: u64 = 0xCF;
pub const VOLUME_UP_USAGE: u64 = 0xE9;
pub const VOLUME_DOWN_USAGE: u64 = 0xEA;

pub const STATE_DOWN: u64 = 1;
pub const STATE_UP: u64 = 2;

pub const BARRIER_TIMEOUT: Duration = Duration::from_secs(2);
pub const BARRIER_ATTEMPTS: usize = 5;

/// A platform-free XPC value tree. This keeps Indigo message construction
/// testable without a live daemon; [`MessageValue::to_xpc`] materializes the
/// same tree into a real `xpc_dictionary_t`.
#[derive(Debug, Clone, PartialEq)]
pub enum MessageValue {
    Bool(bool),
    Uint(u64),
    Double(f64),
    String(String),
    Dictionary(Vec<(String, MessageValue)>),
}

impl MessageValue {
    pub fn dictionary(entries: impl IntoIterator<Item = (&'static str, MessageValue)>) -> Self {
        Self::Dictionary(
            entries
                .into_iter()
                .map(|(key, value)| (key.to_owned(), value))
                .collect(),
        )
    }

    pub fn to_xpc(&self) -> Result<XpcDictionary, CoreError> {
        let dictionary = XpcObject::dictionary();
        match self {
            Self::Dictionary(entries) => {
                for (key, value) in entries {
                    write_value(&dictionary, key, value)?;
                }
            }
            _ => {
                return Err(CoreError::CoreSimulator(
                    "an Indigo message must be a dictionary".into(),
                ));
            }
        }
        Ok(dictionary)
    }
}

fn write_value(
    dictionary: &XpcDictionary,
    key: &str,
    value: &MessageValue,
) -> Result<(), CoreError> {
    let key = CString::new(key)
        .map_err(|_| CoreError::CoreSimulator("an XPC key contained a NUL".into()))?;
    match value {
        MessageValue::Bool(value) => dictionary.set_bool(&key, *value),
        MessageValue::Uint(value) => dictionary.set_u64(&key, *value),
        MessageValue::Double(value) => dictionary.set_f64(&key, *value),
        MessageValue::String(value) => dictionary
            .set_string(&key, value)
            .map_err(|error| CoreError::CoreSimulator(error.to_string()))?,
        MessageValue::Dictionary(entries) => {
            let child = XpcObject::dictionary();
            for (child_key, child_value) in entries {
                write_value(&child, child_key, child_value)?;
            }
            dictionary.set_value(&key, &child);
        }
    }
    Ok(())
}

fn point_value(point: Point) -> MessageValue {
    MessageValue::dictionary([
        ("x", MessageValue::Double(point.x)),
        ("y", MessageValue::Double(point.y)),
    ])
}

/// One `IndigoDigitizerEvent` payload.
#[derive(Debug, Clone, PartialEq)]
pub struct IndigoDigitizer {
    pub event_type: DigitizerEventType,
    pub point_one: Point,
    pub point_two: Option<Point>,
    pub edge: u64,
    pub target: u64,
}

impl IndigoDigitizer {
    pub fn touch(
        event_type: DigitizerEventType,
        point_one: Point,
        point_two: Option<Point>,
    ) -> Self {
        Self {
            event_type,
            point_one,
            point_two,
            edge: 0,
            target: 0,
        }
    }

    pub fn to_value(&self) -> MessageValue {
        let mut payload = vec![
            ("pointOne".to_owned(), point_value(self.point_one)),
            (
                "eventType".to_owned(),
                MessageValue::Uint(self.event_type as u64),
            ),
            ("edge".to_owned(), MessageValue::Uint(self.edge)),
            ("target".to_owned(), MessageValue::Uint(self.target)),
        ];
        if let Some(point_two) = self.point_two {
            payload.insert(1, ("pointTwo".to_owned(), point_value(point_two)));
        }
        MessageValue::dictionary([
            (
                "messageType",
                MessageValue::String("IndigoDigitizerEvent".into()),
            ),
            ("isBarrier", MessageValue::Bool(false)),
            (
                "featureIdentifier",
                MessageValue::String(crate::device::DIGITIZER_SERVICE.into()),
            ),
            ("payload", MessageValue::Dictionary(payload)),
        ])
    }
}

/// One `IndigoButtonEvent` payload.
#[derive(Debug, Clone, PartialEq)]
pub struct IndigoButton {
    pub usage_page: u64,
    pub usage_code: u64,
    pub state: u64,
}

impl IndigoButton {
    pub const fn new(usage_page: u64, usage_code: u64, state: u64) -> Self {
        Self {
            usage_page,
            usage_code,
            state,
        }
    }

    pub fn to_value(&self) -> MessageValue {
        MessageValue::dictionary([
            (
                "messageType",
                MessageValue::String("IndigoButtonEvent".into()),
            ),
            ("isBarrier", MessageValue::Bool(false)),
            (
                "featureIdentifier",
                MessageValue::String(crate::device::DIGITIZER_SERVICE.into()),
            ),
            (
                "payload",
                MessageValue::dictionary([
                    ("usagePage", MessageValue::Uint(self.usage_page)),
                    ("usageCode", MessageValue::Uint(self.usage_code)),
                    ("state", MessageValue::Uint(self.state)),
                ]),
            ),
        ])
    }
}

/// One `IndigoKeyboardButtonEvent` payload.
#[derive(Debug, Clone, PartialEq)]
pub struct IndigoKeyboard {
    pub usage_code: u32,
    pub state: u64,
}

impl IndigoKeyboard {
    pub const fn new(usage_code: u32, state: u64) -> Self {
        Self { usage_code, state }
    }

    pub fn to_value(&self) -> MessageValue {
        MessageValue::dictionary([
            (
                "messageType",
                MessageValue::String("IndigoKeyboardButtonEvent".into()),
            ),
            ("isBarrier", MessageValue::Bool(false)),
            (
                "featureIdentifier",
                MessageValue::String(crate::device::DIGITIZER_SERVICE.into()),
            ),
            (
                "payload",
                MessageValue::dictionary([
                    ("usageCode", MessageValue::Uint(u64::from(self.usage_code))),
                    ("state", MessageValue::Uint(self.state)),
                ]),
            ),
        ])
    }
}

pub fn barrier_value() -> MessageValue {
    MessageValue::dictionary([("isBarrier", MessageValue::Bool(true))])
}

/// A long-lived DTUHID connection. One instance is shared by every operation
/// for the lifetime of the helper.
pub struct Dtuhid {
    connection: XpcConnection,
    invalid: Arc<AtomicBool>,
    closing: Arc<AtomicBool>,
    screen: Size,
    scale: f64,
}

impl Dtuhid {
    pub fn connect(device: &Device) -> Result<Self, CoreError> {
        let port = device.lookup_digitizer()?;
        let endpoint = XpcConnection::endpoint_from_mach_port(port)?;
        let connection = XpcConnection::from_endpoint(&endpoint)?;
        connection.enable_sim2host();

        let invalid = Arc::new(AtomicBool::new(false));
        let closing = Arc::new(AtomicBool::new(false));
        let handler_invalid = Arc::clone(&invalid);
        let handler_closing = Arc::clone(&closing);
        connection.set_event_handler(move |event| {
            if event.is_error && !handler_closing.load(Ordering::SeqCst) {
                eprintln!("ios-sim-hid: XPC event: {}", event.description);
                handler_invalid.store(true, Ordering::SeqCst);
            }
        });
        connection.resume();
        drop(endpoint);

        let mut last_error = None;
        for attempt in 0..BARRIER_ATTEMPTS {
            match barrier_once(&connection) {
                Ok(()) => {
                    return Ok(Self {
                        connection,
                        invalid,
                        closing,
                        screen: device.screen_size(),
                        scale: device.screen_scale(),
                    });
                }
                Err(error) => {
                    last_error = Some(error);
                    if attempt + 1 < BARRIER_ATTEMPTS {
                        sleep(Duration::from_millis(500));
                    }
                }
            }
        }

        connection.cancel();
        Err(CoreError::Barrier(
            last_error
                .map(|error| error.to_string())
                .unwrap_or_else(|| "the barrier didn't complete".into()),
        ))
    }

    pub fn is_healthy(&self) -> bool {
        !self.invalid.load(Ordering::SeqCst)
    }

    pub fn send(&self, message: &MessageValue) -> Result<(), CoreError> {
        if !self.is_healthy() {
            return Err(CoreError::Xpc(sim_xpc::XpcError::ServiceUnavailable));
        }
        let dictionary = message.to_xpc()?;
        self.connection.send(&dictionary);
        Ok(())
    }

    pub fn send_touch(&self, touch: &IndigoDigitizer) -> Result<(), CoreError> {
        let normalized = normalize_touch(touch, self.screen, self.scale)
            .ok_or_else(|| CoreError::CoreSimulator("invalid touch geometry".into()))?;
        self.send(&normalized.to_value())
    }

    /// Flush host-enqueued input and wait for the guest barrier reply.
    pub fn drain(&self) -> Result<(), CoreError> {
        barrier_once(&self.connection)
    }

    pub fn send_button(&self, button: &IndigoButton) -> Result<(), CoreError> {
        self.send(&button.to_value())
    }

    pub fn send_keyboard(&self, keyboard: &IndigoKeyboard) -> Result<(), CoreError> {
        self.send(&keyboard.to_value())
    }

    pub fn cancel(&self) {
        self.closing.store(true, Ordering::SeqCst);
        self.connection.cancel();
    }
}

impl Drop for Dtuhid {
    fn drop(&mut self) {
        self.closing.store(true, Ordering::SeqCst);
    }
}

/// Convert device points to DTUHID's normalized `0...1` coordinates.
fn normalize_touch(touch: &IndigoDigitizer, screen: Size, scale: f64) -> Option<IndigoDigitizer> {
    let point_one = normalize(touch.point_one, screen, scale)?;
    let point_two = match touch.point_two {
        Some(point) => Some(normalize(point, screen, scale)?),
        None => None,
    };
    Some(IndigoDigitizer {
        event_type: touch.event_type,
        point_one,
        point_two,
        edge: touch.edge,
        target: touch.target,
    })
}

fn barrier_once(connection: &XpcConnection) -> Result<(), CoreError> {
    let message = barrier_value().to_xpc()?;
    let reply = connection.send_with_reply(&message, BARRIER_TIMEOUT)?;
    drop(reply);
    Ok(())
}

#[cfg(test)]
mod tests {
    use sim_protocol::contact::DigitizerEventType;

    use super::*;

    #[test]
    fn a_touch_message_has_the_documented_envelope() {
        let message =
            IndigoDigitizer::touch(DigitizerEventType::Start, Point::new(0.25, 0.75), None)
                .to_value();

        let MessageValue::Dictionary(envelope) = &message else {
            panic!("expected a dictionary");
        };
        assert_eq!(
            field(envelope, "messageType"),
            Some(&MessageValue::String("IndigoDigitizerEvent".into()))
        );
        assert_eq!(
            field(envelope, "isBarrier"),
            Some(&MessageValue::Bool(false))
        );
        assert_eq!(
            field(envelope, "featureIdentifier"),
            Some(&MessageValue::String(
                "com.apple.coredevice.feature.remote.hid.digitizer".into()
            ))
        );

        let MessageValue::Dictionary(payload) = field(envelope, "payload").unwrap() else {
            panic!("expected a payload dictionary");
        };
        let MessageValue::Dictionary(point) = field(payload, "pointOne").unwrap() else {
            panic!("expected pointOne");
        };
        assert_eq!(field(point, "x"), Some(&MessageValue::Double(0.25)));
        assert_eq!(field(point, "y"), Some(&MessageValue::Double(0.75)));
        assert_eq!(
            field(payload, "eventType"),
            Some(&MessageValue::Uint(digitizer_type(
                DigitizerEventType::Start
            )))
        );
        assert_eq!(field(payload, "edge"), Some(&MessageValue::Uint(0)));
        assert_eq!(field(payload, "target"), Some(&MessageValue::Uint(0)));
    }

    #[test]
    fn two_finger_touches_include_point_two() {
        let message = IndigoDigitizer::touch(
            DigitizerEventType::Position,
            Point::new(0.1, 0.2),
            Some(Point::new(0.8, 0.9)),
        )
        .to_value();
        let MessageValue::Dictionary(envelope) = message else {
            panic!("expected a dictionary");
        };
        let MessageValue::Dictionary(payload) = field(&envelope, "payload").unwrap() else {
            panic!("expected a payload");
        };
        let MessageValue::Dictionary(point_two) = field(payload, "pointTwo").unwrap() else {
            panic!("expected pointTwo");
        };
        assert_eq!(field(point_two, "x"), Some(&MessageValue::Double(0.8)));
        assert_eq!(field(point_two, "y"), Some(&MessageValue::Double(0.9)));
    }

    #[test]
    fn buttons_use_the_consumer_usage_page() {
        let message = IndigoButton::new(USAGE_PAGE_CONSUMER, HOME_USAGE, STATE_DOWN).to_value();
        let MessageValue::Dictionary(envelope) = message else {
            panic!("expected a dictionary");
        };
        let MessageValue::Dictionary(payload) = field(&envelope, "payload").unwrap() else {
            panic!("expected a payload");
        };
        assert_eq!(field(payload, "usagePage"), Some(&MessageValue::Uint(0x0C)));
        assert_eq!(field(payload, "usageCode"), Some(&MessageValue::Uint(0x40)));
        assert_eq!(field(payload, "state"), Some(&MessageValue::Uint(1)));
    }

    #[test]
    fn keyboard_messages_use_keyboard_events() {
        let message = IndigoKeyboard::new(40, STATE_UP).to_value();
        let MessageValue::Dictionary(envelope) = message else {
            panic!("expected a dictionary");
        };
        assert_eq!(
            field(&envelope, "messageType"),
            Some(&MessageValue::String("IndigoKeyboardButtonEvent".into()))
        );
        let MessageValue::Dictionary(payload) = field(&envelope, "payload").unwrap() else {
            panic!("expected a payload");
        };
        assert_eq!(field(payload, "usageCode"), Some(&MessageValue::Uint(40)));
        assert_eq!(field(payload, "state"), Some(&MessageValue::Uint(2)));
    }

    #[test]
    fn barrier_is_a_plain_request() {
        assert_eq!(
            barrier_value(),
            MessageValue::Dictionary(vec![("isBarrier".into(), MessageValue::Bool(true))])
        );
    }

    #[test]
    fn device_points_are_normalized_before_sending() {
        let touch = IndigoDigitizer::touch(
            DigitizerEventType::Start,
            Point::new(200.0, 400.0),
            Some(Point::new(100.0, 200.0)),
        );
        let normalized = normalize_touch(&touch, Size::new(400.0, 800.0), 2.0).unwrap();
        assert!((normalized.point_one.x - 1.0).abs() < 1e-9);
        assert!((normalized.point_one.y - 1.0).abs() < 1e-9);
        assert!((normalized.point_two.unwrap().x - 0.5).abs() < 1e-9);
        assert!((normalized.point_two.unwrap().y - 0.5).abs() < 1e-9);
        assert_eq!(normalized.event_type, DigitizerEventType::Start);
    }

    #[test]
    fn message_values_materialize_into_xpc() {
        let message = IndigoDigitizer::touch(DigitizerEventType::End, Point::new(1.0, 0.0), None);
        let dictionary = message.to_value().to_xpc().expect("xpc dictionary");
        assert_eq!(
            dictionary.get_string(c"messageType").as_deref(),
            Some("IndigoDigitizerEvent")
        );
        let payload = dictionary.get_dictionary(c"payload").expect("payload");
        let point = payload.get_dictionary(c"pointOne").expect("pointOne");
        assert!((point.get_f64(c"x").unwrap() - 1.0).abs() < f64::EPSILON);
        assert_eq!(payload.get_u64(c"eventType"), Some(2));
    }

    fn field<'a>(entries: &'a [(String, MessageValue)], key: &str) -> Option<&'a MessageValue> {
        entries
            .iter()
            .find_map(|(name, value)| (name == key).then_some(value))
    }

    fn digitizer_type(value: DigitizerEventType) -> u64 {
        value as u64
    }
}
