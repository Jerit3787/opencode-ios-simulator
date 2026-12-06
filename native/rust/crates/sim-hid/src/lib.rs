//! The `ios-sim-hid` command loop, backend trait, and legacy-compatible
//! operation semantics.

mod backend;
mod entry;

pub use entry::run;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{Receiver, RecvTimeoutError};
use std::time::Duration;

use serde_json::{Map, Value};
use sim_core::CoreError;
use sim_protocol::contact::{ContactTracker, DigitizerEventType};
use sim_protocol::geometry::{Point, swipe_points};
use sim_protocol::hello::Hello;
use sim_protocol::request::{
    Button, Operation, Orientation, PathSample, TouchPhase, VolumeDirection,
};
use sim_protocol::response::Response;

/// A failure that maps to one JSON error response.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OpError {
    pub code: &'static str,
    pub message: String,
}

impl OpError {
    pub fn new(code: &'static str, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
        }
    }

    pub fn invalid(message: impl Into<String>) -> Self {
        Self::new("invalid_request", message)
    }

    pub fn unsupported(message: impl Into<String>) -> Self {
        Self::new("unsupported_op", message)
    }
}

impl From<CoreError> for OpError {
    fn from(error: CoreError) -> Self {
        Self {
            code: error.code(),
            message: error.to_string(),
        }
    }
}

/// The simulator-side primitives the command loop needs. Keeping this trait
/// small lets the NDJSON loop run against a fake backend in tests.
pub trait Backend {
    fn ping(&mut self) -> Result<(), OpError>;

    fn send_touch(
        &mut self,
        event_type: DigitizerEventType,
        point_one: Point,
        point_two: Option<Point>,
    ) -> Result<(), OpError>;

    fn button(&mut self, usage_page: u64, usage_code: u64, state: u64) -> Result<(), OpError>;

    fn key(&mut self, usage_code: u32, state: u64) -> Result<(), OpError>;

    fn orientation(&mut self, orientation: Orientation) -> Result<(), OpError>;

    fn keyboard(&mut self, enabled: bool) -> Result<(), OpError>;

    fn slow_animations(&mut self, enabled: bool) -> Result<(), OpError>;

    /// Flush any final input before the connection is cancelled.
    fn flush(&mut self) -> Result<(), OpError> {
        Ok(())
    }
}

/// Delays used by composite gestures. Tests use [`Timing::instant`] so the
/// command loop doesn't spend wall-clock time.
#[derive(Debug, Clone, Copy)]
pub struct Timing {
    pub tap: Duration,
    pub button: Duration,
    pub volume: Duration,
    pub key: Duration,
    pub apple_pay_gap: Duration,
}

impl Timing {
    pub const fn default_timing() -> Self {
        Self {
            tap: Duration::from_millis(50),
            button: Duration::from_millis(100),
            volume: Duration::from_millis(120),
            key: Duration::from_millis(20),
            apple_pay_gap: Duration::from_millis(150),
        }
    }

    pub const fn instant() -> Self {
        Self {
            tap: Duration::ZERO,
            button: Duration::ZERO,
            volume: Duration::ZERO,
            key: Duration::ZERO,
            apple_pay_gap: Duration::ZERO,
        }
    }
}

impl Default for Timing {
    fn default() -> Self {
        Self::default_timing()
    }
}

/// One line of input from the parent.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Input {
    Line(String),
    Eof,
    Error(String),
}

/// The stateful operation dispatcher.
pub struct HidService<B: Backend> {
    backend: B,
    timing: Timing,
    primary: ContactTracker,
    secondary: ContactTracker,
    last_point: Point,
    last_second: Point,
}

impl<B: Backend> HidService<B> {
    pub fn new(backend: B) -> Self {
        Self::with_timing(backend, Timing::default())
    }

    pub fn with_timing(backend: B, timing: Timing) -> Self {
        Self {
            backend,
            timing,
            primary: ContactTracker::new(),
            secondary: ContactTracker::new(),
            last_point: Point::new(0.0, 0.0),
            last_second: Point::new(0.0, 0.0),
        }
    }

    pub fn backend(&self) -> &B {
        &self.backend
    }

    pub fn backend_mut(&mut self) -> &mut B {
        &mut self.backend
    }

    /// Run one parsed operation. `Some(fields)` becomes a value response with
    /// extra fields; `None` is the legacy `{"id":n,"ok":true}`.
    pub fn execute(&mut self, operation: Operation) -> Result<Option<Map<String, Value>>, OpError> {
        match operation {
            Operation::Hello { .. } => {
                let Value::Object(fields) = hello().to_value() else {
                    return Err(OpError::new("internal_error", "hello wasn't an object"));
                };
                Ok(Some(fields))
            }
            Operation::Ping => self.backend.ping().map(|()| None),
            Operation::Tap { x, y, duration } => {
                self.tap(Point::new(x, y), duration)?;
                Ok(None)
            }
            Operation::Swipe {
                x1,
                y1,
                x2,
                y2,
                duration,
            } => {
                self.swipe(Point::new(x1, y1), Point::new(x2, y2), duration)?;
                Ok(None)
            }
            Operation::Touch { x, y, phase } => {
                let point = Point::new(x, y);
                match phase {
                    TouchPhase::Down => self.touch_down(point)?,
                    TouchPhase::Up => self.touch_up(Some(point))?,
                }
                Ok(None)
            }
            Operation::TouchDown { x, y } => {
                self.touch_down(Point::new(x, y))?;
                Ok(None)
            }
            Operation::TouchMove { x, y } => {
                self.touch_move(Point::new(x, y))?;
                Ok(None)
            }
            Operation::TouchUp { point } => {
                self.touch_up(point)?;
                Ok(None)
            }
            Operation::TouchPath { points, two_finger } => {
                if two_finger {
                    self.touch_two_finger_path(&points)?;
                } else {
                    self.touch_path(&points)?;
                }
                Ok(None)
            }
            Operation::Button { button } => {
                self.button(button)?;
                Ok(None)
            }
            Operation::Volume { direction } => {
                self.volume(direction)?;
                Ok(None)
            }
            Operation::Key { keycode } => {
                self.key(keycode)?;
                Ok(None)
            }
            Operation::KeyCombo { modifiers, keycode } => {
                self.key_combo(&modifiers, keycode)?;
                Ok(None)
            }
            Operation::Orientation { orientation } => {
                self.backend.orientation(orientation)?;
                Ok(None)
            }
            Operation::Keyboard { enabled } => {
                self.backend.keyboard(enabled)?;
                Ok(None)
            }
            Operation::SlowAnimations { enabled } => {
                self.backend.slow_animations(enabled)?;
                Ok(None)
            }
            Operation::Posture | Operation::SetPosture { .. } => Err(OpError::unsupported(
                "no hinge on this device; posture is only available on iPhone Duo",
            )),
        }
    }

    fn tap(&mut self, point: Point, duration: Option<f64>) -> Result<(), OpError> {
        self.lift_all()?;
        let event = self.primary.begin();
        self.send(event, point, None)?;
        sleep_seconds(duration.unwrap_or(self.timing.tap.as_secs_f64()));
        let event = self
            .primary
            .end()
            .ok_or_else(|| OpError::new("internal_error", "the contact vanished"))?;
        self.send(event, point, None)
    }

    fn swipe(&mut self, start: Point, end: Point, duration: f64) -> Result<(), OpError> {
        let samples = swipe_points(start, end, sim_protocol::DEFAULT_SWIPE_DELTA, duration);
        if samples.is_empty() {
            return Err(OpError::invalid("the swipe has invalid coordinates"));
        }
        let mut points: Vec<PathSample> = samples
            .into_iter()
            .map(|sample| PathSample {
                point: sample.point,
                second: None,
                dt_ms: sample.dt_ms as f64,
            })
            .collect();
        // FBSimulatorControl sends one final down at the endpoint before the
        // up. Keep that cadence so scroll/fling recognizers see a stationary
        // final position.
        if let Some(last) = points.last().cloned() {
            points.push(PathSample {
                point: last.point,
                second: None,
                dt_ms: 0.0,
            });
        }
        self.touch_path(&points)
    }

    fn touch_down(&mut self, point: Point) -> Result<(), OpError> {
        if self.secondary.is_active() {
            self.lift_all()?;
        }
        let event = self.primary.begin();
        self.send(event, point, None)
    }

    fn touch_move(&mut self, point: Point) -> Result<(), OpError> {
        let event = self
            .primary
            .move_to()
            .ok_or_else(|| OpError::invalid("no active touch"))?;
        self.send(event, point, None)
    }

    fn touch_up(&mut self, point: Option<Point>) -> Result<(), OpError> {
        if self.secondary.is_active() {
            self.lift_all()?;
            return Ok(());
        }
        let Some(event) = self.primary.end() else {
            // touchUp is idempotent; the TypeScript side can call it twice.
            return Ok(());
        };
        let point = point.unwrap_or(self.last_point);
        self.send(event, point, None)
    }

    fn touch_path(&mut self, samples: &[PathSample]) -> Result<(), OpError> {
        self.lift_all()?;
        let last = samples.len().saturating_sub(1);
        for (index, sample) in samples.iter().enumerate() {
            if index > 0 {
                sleep_ms(sample.dt_ms);
            }
            let event = if index == 0 {
                self.primary.begin()
            } else if index == last {
                self.primary
                    .end()
                    .ok_or_else(|| OpError::new("internal_error", "the contact vanished"))?
            } else {
                self.primary
                    .move_to()
                    .ok_or_else(|| OpError::new("internal_error", "the contact vanished"))?
            };
            self.send(event, sample.point, None)?;
        }
        Ok(())
    }

    fn touch_two_finger_path(&mut self, samples: &[PathSample]) -> Result<(), OpError> {
        self.lift_all()?;
        let last = samples.len().saturating_sub(1);
        for (index, sample) in samples.iter().enumerate() {
            if index > 0 {
                sleep_ms(sample.dt_ms);
            }
            let second = sample
                .second
                .ok_or_else(|| OpError::invalid("touch2Path needs x2 and y2"))?;
            let event = if index == 0 {
                let _ = self.primary.begin();
                let _ = self.secondary.begin();
                DigitizerEventType::Start
            } else if index == last {
                let _ = self.primary.end();
                let _ = self.secondary.end();
                DigitizerEventType::End
            } else {
                let _ = self.primary.move_to();
                let _ = self.secondary.move_to();
                DigitizerEventType::Position
            };
            self.send(event, sample.point, Some(second))?;
        }
        Ok(())
    }

    fn button(&mut self, button: Button) -> Result<(), OpError> {
        match button {
            Button::Home => self.press(0x40, self.timing.button),
            Button::Lock | Button::SideButton => self.press(0x30, self.timing.button),
            Button::Siri => self.press(0xCF, self.timing.button),
            Button::ApplePay => {
                self.press(0x30, self.timing.button)?;
                std::thread::sleep(self.timing.apple_pay_gap);
                self.press(0x30, self.timing.button)
            }
        }
    }

    fn press(&mut self, usage: u64, hold: Duration) -> Result<(), OpError> {
        self.backend.button(
            sim_core::dtuhid::USAGE_PAGE_CONSUMER,
            usage,
            sim_core::dtuhid::STATE_DOWN,
        )?;
        std::thread::sleep(hold);
        self.backend.button(
            sim_core::dtuhid::USAGE_PAGE_CONSUMER,
            usage,
            sim_core::dtuhid::STATE_UP,
        )
    }

    fn volume(&mut self, direction: VolumeDirection) -> Result<(), OpError> {
        let usage = match direction {
            VolumeDirection::Up => 0xE9,
            VolumeDirection::Down => 0xEA,
        };
        self.press(usage, self.timing.volume)
    }

    fn key(&mut self, usage_code: u32) -> Result<(), OpError> {
        self.backend.key(usage_code, sim_core::dtuhid::STATE_DOWN)?;
        std::thread::sleep(self.timing.key);
        self.backend.key(usage_code, sim_core::dtuhid::STATE_UP)
    }

    fn key_combo(&mut self, modifiers: &[u32], keycode: u32) -> Result<(), OpError> {
        for modifier in modifiers {
            self.backend.key(*modifier, sim_core::dtuhid::STATE_DOWN)?;
        }
        self.backend.key(keycode, sim_core::dtuhid::STATE_DOWN)?;
        self.backend.key(keycode, sim_core::dtuhid::STATE_UP)?;
        for modifier in modifiers.iter().rev() {
            self.backend.key(*modifier, sim_core::dtuhid::STATE_UP)?;
        }
        Ok(())
    }

    fn send(
        &mut self,
        event_type: DigitizerEventType,
        point_one: Point,
        point_two: Option<Point>,
    ) -> Result<(), OpError> {
        self.backend.send_touch(event_type, point_one, point_two)?;
        self.last_point = point_one;
        if let Some(point_two) = point_two {
            self.last_second = point_two;
        }
        Ok(())
    }

    /// Lift any active contact before starting a new gesture.
    fn lift_all(&mut self) -> Result<(), OpError> {
        if self.primary.is_active() {
            let event = self
                .primary
                .end()
                .ok_or_else(|| OpError::new("internal_error", "the contact vanished"))?;
            self.backend.send_touch(event, self.last_point, None)?;
        }
        if self.secondary.is_active() {
            let event = self
                .secondary
                .end()
                .ok_or_else(|| OpError::new("internal_error", "the contact vanished"))?;
            self.backend
                .send_touch(event, self.last_point, Some(self.last_second))?;
        }
        Ok(())
    }

    /// Flush the backend after a cleanup gesture.
    pub fn flush(&mut self) {
        let _ = self.backend.flush();
    }

    /// Cleanup path for EOF/SIGTERM: never fail the process on a lift error.
    pub fn lift_all_best_effort(&mut self) {
        if self.primary.is_active()
            && let Some(event) = self.primary.end()
        {
            let _ = self.backend.send_touch(event, self.last_point, None);
        }
        if self.secondary.is_active()
            && let Some(event) = self.secondary.end()
        {
            let _ = self
                .backend
                .send_touch(event, self.last_point, Some(self.last_second));
        }
    }
}

fn sleep_seconds(seconds: f64) {
    if seconds.is_finite() && seconds > 0.0 {
        // Keep a malformed request from pinning the helper for minutes.
        std::thread::sleep(Duration::from_secs_f64(seconds.min(30.0)));
    }
}

fn sleep_ms(milliseconds: f64) {
    if milliseconds.is_finite() && milliseconds > 0.0 {
        std::thread::sleep(Duration::from_secs_f64((milliseconds / 1_000.0).min(30.0)));
    }
}

/// Protocol metadata used by `hello` and `--protocol-version`.
pub fn hello() -> Hello {
    Hello::new(
        env!("CARGO_PKG_VERSION"),
        option_env!("GIT_COMMIT").unwrap_or("unknown"),
    )
}

/// Process one input channel until EOF, a shutdown signal, or a fatal output
/// error.
pub fn run_loop<W, B>(
    input: &Receiver<Input>,
    output: &mut W,
    service: &mut HidService<B>,
    shutdown: &AtomicBool,
) -> std::io::Result<()>
where
    W: std::io::Write,
    B: Backend,
{
    loop {
        if shutdown.load(Ordering::SeqCst) {
            break;
        }
        match input.recv_timeout(Duration::from_millis(100)) {
            Ok(Input::Line(line)) => {
                if line.trim().is_empty() {
                    continue;
                }
                handle_line(&line, output, service)?;
            }
            Ok(Input::Eof) | Ok(Input::Error(_)) => break,
            Err(RecvTimeoutError::Timeout) => continue,
            Err(RecvTimeoutError::Disconnected) => break,
        }
    }

    service.lift_all_best_effort();
    service.flush();
    Ok(())
}

fn handle_line<W, B>(line: &str, output: &mut W, service: &mut HidService<B>) -> std::io::Result<()>
where
    W: std::io::Write,
    B: Backend,
{
    let response = match sim_protocol::request::RawRequest::parse(line) {
        Ok(request) => {
            let id = request.id;
            match request.operation() {
                Ok(operation) => match service.execute(operation) {
                    Ok(Some(fields)) => Response::value(id, fields),
                    Ok(None) => Response::ok(id),
                    Err(error) => Response::error(id, error.code, error.message),
                },
                Err(error) => Response::error(id, error.code(), error.to_string()),
            }
        }
        Err(error) => Response::error(0, error.code(), error.to_string()),
    };

    write_response(output, &response)
}

fn write_response<W: std::io::Write>(output: &mut W, response: &Response) -> std::io::Result<()> {
    output.write_all(response.to_json().as_bytes())?;
    output.write_all(b"\n")?;
    output.flush()
}

/// A backend that records calls. Used by the command-loop tests and by the
/// live probe path when a deterministic transcript is wanted.
#[derive(Debug, Default)]
pub struct RecordingBackend {
    pub events: Vec<String>,
    pub fail: Option<OpError>,
}

impl Backend for RecordingBackend {
    fn ping(&mut self) -> Result<(), OpError> {
        if let Some(error) = &self.fail {
            return Err(error.clone());
        }
        self.events.push("ping".into());
        Ok(())
    }

    fn send_touch(
        &mut self,
        event_type: DigitizerEventType,
        point_one: Point,
        point_two: Option<Point>,
    ) -> Result<(), OpError> {
        if let Some(error) = &self.fail {
            return Err(error.clone());
        }
        self.events.push(format!(
            "touch {:?} ({:.3},{:.3}) {:?}",
            event_type, point_one.x, point_one.y, point_two
        ));
        Ok(())
    }

    fn button(&mut self, usage_page: u64, usage_code: u64, state: u64) -> Result<(), OpError> {
        if let Some(error) = &self.fail {
            return Err(error.clone());
        }
        self.events
            .push(format!("button {usage_page:#x} {usage_code:#x} {state}"));
        Ok(())
    }

    fn key(&mut self, usage_code: u32, state: u64) -> Result<(), OpError> {
        if let Some(error) = &self.fail {
            return Err(error.clone());
        }
        self.events.push(format!("key {usage_code} {state}"));
        Ok(())
    }

    fn orientation(&mut self, orientation: Orientation) -> Result<(), OpError> {
        if let Some(error) = &self.fail {
            return Err(error.clone());
        }
        self.events.push(format!("orientation {orientation:?}"));
        Ok(())
    }

    fn keyboard(&mut self, enabled: bool) -> Result<(), OpError> {
        if let Some(error) = &self.fail {
            return Err(error.clone());
        }
        self.events.push(format!("keyboard {enabled}"));
        Ok(())
    }

    fn slow_animations(&mut self, enabled: bool) -> Result<(), OpError> {
        if let Some(error) = &self.fail {
            return Err(error.clone());
        }
        self.events.push(format!("slowAnimations {enabled}"));
        Ok(())
    }
}

/// Collect response lines from a run. Kept here so integration tests and
/// examples can share the framing check.
pub fn responses(text: &[u8]) -> Vec<Value> {
    String::from_utf8_lossy(text)
        .lines()
        .filter_map(|line| serde_json::from_str(line).ok())
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc::channel;

    fn run(lines: &[&str]) -> (Vec<Value>, Vec<String>) {
        let (sender, receiver) = channel();
        let mut service = HidService::with_timing(RecordingBackend::default(), Timing::instant());
        let mut output = Vec::new();
        for line in lines {
            sender.send(Input::Line((*line).to_owned())).unwrap();
        }
        sender.send(Input::Eof).unwrap();
        run_loop(
            &receiver,
            &mut output,
            &mut service,
            &AtomicBool::new(false),
        )
        .unwrap();
        let events = service.backend().events.clone();
        (responses(&output), events)
    }

    #[test]
    fn tap_and_swipe_are_idle_truthful() {
        let (responses, events) = run(&[
            r#"{"id":1,"op":"ping"}"#,
            r#"{"id":2,"op":"tap","x":10,"y":20}"#,
            r#"{"id":3,"op":"swipe","x1":0,"y1":0,"x2":30,"y2":0,"duration":0}"#,
            r#"{"id":4,"op":"ping"}"#,
        ]);
        assert_eq!(responses.len(), 4);
        assert!(responses.iter().all(|value| value["ok"] == true));
        assert_eq!(events[0], "ping");
        assert!(events[1].starts_with("touch Start"));
        assert!(events[2].starts_with("touch End"));
        assert!(events[3].starts_with("touch Start"));
        assert!(events[4].starts_with("touch Position"));
        assert!(events[5].starts_with("touch Position"));
        assert!(events[6].starts_with("touch Position"));
        assert!(events[7].starts_with("touch End"));
        assert_eq!(events[8], "ping");
    }

    #[test]
    fn touch_down_repeats_become_positions_and_up_is_idempotent() {
        let (responses, events) = run(&[
            r#"{"id":1,"op":"touchDown","x":1,"y":2}"#,
            r#"{"id":2,"op":"touchDown","x":3,"y":4}"#,
            r#"{"id":3,"op":"touchMove","x":5,"y":6}"#,
            r#"{"id":4,"op":"touchUp","x":7,"y":8}"#,
            r#"{"id":5,"op":"touchUp","x":9,"y":10}"#,
        ]);
        assert!(responses.iter().all(|value| value["ok"] == true));
        assert!(events[0].contains("Start"));
        assert!(events[1].contains("Position"));
        assert!(events[2].contains("Position"));
        assert!(events[3].contains("End"));
        assert_eq!(events.len(), 4);
    }

    #[test]
    fn touch_move_without_a_contact_is_an_error() {
        let (responses, events) = run(&[r#"{"id":1,"op":"touchMove","x":1,"y":2}"#]);
        assert_eq!(responses[0]["ok"], false);
        assert_eq!(responses[0]["code"], "invalid_request");
        assert_eq!(responses[0]["error"], "no active touch");
        assert!(events.is_empty());
    }

    #[test]
    fn a_path_is_start_positions_end() {
        let (responses, events) = run(&[
            r#"{"id":1,"op":"touchPath","points":[{"x":0,"y":0},{"x":1,"y":1},{"x":2,"y":2}]}"#,
        ]);
        assert_eq!(responses[0]["ok"], true);
        assert_eq!(events.len(), 3);
        assert!(events[0].contains("Start"));
        assert!(events[1].contains("Position"));
        assert!(events[2].contains("End"));
    }

    #[test]
    fn a_two_finger_path_carries_point_two() {
        let (responses, events) = run(&[
            r#"{"id":1,"op":"touch2Path","points":[{"x1":0,"y1":0,"x2":1,"y2":1},{"x1":2,"y1":2,"x2":3,"y2":3}]}"#,
        ]);
        assert_eq!(responses[0]["ok"], true);
        assert_eq!(events.len(), 2);
        assert!(events[0].contains("Start"));
        assert!(events[0].contains("Some(Point { x: 1.0, y: 1.0 })"));
        assert!(events[1].contains("End"));
    }

    #[test]
    fn buttons_volumes_and_keys_use_the_expected_usages() {
        let (responses, events) = run(&[
            r#"{"id":1,"op":"button","button":"home"}"#,
            r#"{"id":2,"op":"button","button":"lock"}"#,
            r#"{"id":3,"op":"button","button":"apple-pay"}"#,
            r#"{"id":4,"op":"volume","direction":"up"}"#,
            r#"{"id":5,"op":"volume","direction":"down"}"#,
            r#"{"id":6,"op":"key","keycode":40}"#,
            r#"{"id":7,"op":"keyCombo","modifiers":[227],"keycode":40}"#,
        ]);
        assert!(responses.iter().all(|value| value["ok"] == true));
        assert_eq!(events[0], "button 0xc 0x40 1");
        assert_eq!(events[1], "button 0xc 0x40 2");
        assert_eq!(events[2], "button 0xc 0x30 1");
        assert_eq!(events[3], "button 0xc 0x30 2");
        assert_eq!(events[4], "button 0xc 0x30 1");
        assert_eq!(events[5], "button 0xc 0x30 2");
        assert_eq!(events[6], "button 0xc 0x30 1");
        assert_eq!(events[7], "button 0xc 0x30 2");
        assert_eq!(events[8], "button 0xc 0xe9 1");
        assert_eq!(events[9], "button 0xc 0xe9 2");
        assert_eq!(events[10], "button 0xc 0xea 1");
        assert_eq!(events[11], "button 0xc 0xea 2");
        assert_eq!(events[12], "key 40 1");
        assert_eq!(events[13], "key 40 2");
        assert_eq!(events[14], "key 227 1");
        assert_eq!(events[15], "key 40 1");
        assert_eq!(events[16], "key 40 2");
        assert_eq!(events[17], "key 227 2");
    }

    #[test]
    fn posture_returns_a_no_hinge_unsupported_error() {
        let (responses, _) = run(&[
            r#"{"id":1,"op":"posture"}"#,
            r#"{"id":2,"op":"setPosture","degrees":90}"#,
        ]);
        for response in responses {
            assert_eq!(response["ok"], false);
            assert_eq!(response["code"], "unsupported_op");
            assert!(response["error"].as_str().unwrap().contains("no hinge"));
        }
    }

    #[test]
    fn malformed_input_gets_id_zero_and_a_code() {
        let (responses, _) = run(&[
            "not json",
            r#"{"id":1,"op":"nope"}"#,
            r#"{"id":2,"op":"tap","x":1}"#,
        ]);
        assert_eq!(responses[0]["id"], 0);
        assert_eq!(responses[0]["code"], "invalid_json");
        assert_eq!(responses[1]["id"], 1);
        assert_eq!(responses[1]["code"], "unknown_op");
        assert_eq!(responses[2]["id"], 2);
        assert_eq!(responses[2]["code"], "invalid_request");
    }

    #[test]
    fn hello_reports_protocol_metadata() {
        let (responses, _) = run(&[r#"{"id":1,"op":"hello","protocol":1}"#]);
        assert_eq!(responses[0]["ok"], true);
        assert_eq!(responses[0]["type"], "hello");
        assert_eq!(responses[0]["protocol"], 1);
        assert!(
            responses[0]["features"]
                .as_array()
                .unwrap()
                .iter()
                .any(|value| value == "hid.touch")
        );
    }

    #[test]
    fn backend_failures_are_structured() {
        let (sender, receiver) = channel();
        let mut backend = RecordingBackend {
            fail: Some(OpError::new("transport_unavailable", "no dtuhidd")),
            ..RecordingBackend::default()
        };
        backend.events.clear();
        let mut service = HidService::with_timing(backend, Timing::instant());
        let mut output = Vec::new();
        sender
            .send(Input::Line(r#"{"id":7,"op":"ping"}"#.into()))
            .unwrap();
        sender.send(Input::Eof).unwrap();
        run_loop(
            &receiver,
            &mut output,
            &mut service,
            &AtomicBool::new(false),
        )
        .unwrap();
        let responses = responses(&output);
        assert_eq!(responses[0]["id"], 7);
        assert_eq!(responses[0]["ok"], false);
        assert_eq!(responses[0]["code"], "transport_unavailable");
        assert_eq!(responses[0]["error"], "no dtuhidd");
    }

    #[test]
    fn eof_lifts_an_open_contact() {
        let (sender, receiver) = channel();
        let mut service = HidService::with_timing(RecordingBackend::default(), Timing::instant());
        let mut output = Vec::new();
        sender
            .send(Input::Line(
                r#"{"id":1,"op":"touchDown","x":5,"y":6}"#.into(),
            ))
            .unwrap();
        sender.send(Input::Eof).unwrap();
        run_loop(
            &receiver,
            &mut output,
            &mut service,
            &AtomicBool::new(false),
        )
        .unwrap();
        let events = &service.backend().events;
        assert_eq!(events.len(), 2);
        assert!(events[0].contains("Start"));
        assert!(events[1].contains("End"));
    }

    #[test]
    fn shutdown_flag_stops_the_loop_and_lifts() {
        let (_sender, receiver) = channel();
        let shutdown = AtomicBool::new(true);
        let mut service = HidService::with_timing(RecordingBackend::default(), Timing::instant());
        service
            .execute(Operation::TouchDown { x: 1.0, y: 1.0 })
            .unwrap();
        let mut output = Vec::new();
        run_loop(&receiver, &mut output, &mut service, &shutdown).unwrap();
        let events = &service.backend().events;
        assert!(events.last().unwrap().contains("End"));
    }
}
