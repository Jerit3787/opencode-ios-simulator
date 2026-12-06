//! Input abstraction. The first slice sends HID directly through
//! `sim_core::dtuhid`; the same trait is the seam for the Rust HID sidecar from
//! `01-hid-video.md`.

use std::thread::sleep;
use std::time::Duration;

use sim_core::dtuhid::{Dtuhid, IndigoDigitizer, IndigoKeyboard, STATE_DOWN, STATE_UP};
use sim_core::{CoreError, Device};
use sim_protocol::contact::DigitizerEventType;
use sim_protocol::geometry::Point;

use crate::error::AxError;
use crate::typing::{KeyEvent, LEFT_SHIFT, text_to_events};

pub const DEFAULT_TAP_HOLD: Duration = Duration::from_millis(50);
const KEY_HOLD: Duration = Duration::from_millis(12);

pub trait InputBackend {
    fn tap(&mut self, point: Point, hold: Option<f64>) -> Result<(), AxError>;

    fn key(&mut self, event: KeyEvent) -> Result<(), AxError>;

    fn type_text(&mut self, text: &str) -> Result<(), AxError> {
        let events = text_to_events(text)?;
        for event in events {
            self.key(event)?;
        }
        Ok(())
    }

    fn flush(&mut self) -> Result<(), AxError> {
        Ok(())
    }
}

/// The production input path. `Dtuhid` normalizes logical points to the
/// simulator's `0...1` space internally.
pub struct CoreHidInput {
    dtuhid: Dtuhid,
}

impl CoreHidInput {
    pub fn connect(device: &Device) -> Result<Self, AxError> {
        let dtuhid = Dtuhid::connect(device).map_err(|error| {
            AxError::input_failed(format!(
                "couldn't connect to the simulator digitizer: {error}"
            ))
        })?;
        Ok(Self { dtuhid })
    }

    fn send_touch(&mut self, event_type: DigitizerEventType, point: Point) -> Result<(), AxError> {
        self.dtuhid
            .send_touch(&IndigoDigitizer::touch(event_type, point, None))
            .map_err(input_error)
    }

    fn send_key(&mut self, usage: u32, state: u64) -> Result<(), AxError> {
        self.dtuhid
            .send_keyboard(&IndigoKeyboard::new(usage, state))
            .map_err(input_error)
    }
}

impl InputBackend for CoreHidInput {
    fn tap(&mut self, point: Point, hold: Option<f64>) -> Result<(), AxError> {
        if !point.is_finite() {
            return Err(AxError::input_failed("the tap point isn't finite"));
        }
        self.send_touch(DigitizerEventType::Start, point)
            .map_err(|error| error.sent_input(true))?;
        let hold = hold
            .filter(|value| value.is_finite() && *value > 0.0)
            .map(|value| Duration::from_secs_f64(value.min(10.0)))
            .unwrap_or(DEFAULT_TAP_HOLD);
        sleep(hold);
        self.send_touch(DigitizerEventType::End, point)
            .map_err(|error| error.sent_input(true))?;
        self.dtuhid.drain().map_err(|error| {
            input_error(error)
                .sent_input(true)
                .retryable(false)
                .recovery("inputIncomplete")
        })
    }

    fn key(&mut self, event: KeyEvent) -> Result<(), AxError> {
        if event.shift {
            self.send_key(LEFT_SHIFT, STATE_DOWN)
                .map_err(|error| error.sent_input(true))?;
        }
        let result = (|| {
            self.send_key(event.usage, STATE_DOWN)?;
            sleep(KEY_HOLD);
            self.send_key(event.usage, STATE_UP)
        })();
        if event.shift {
            let shift_up = self.send_key(LEFT_SHIFT, STATE_UP);
            if let Err(error) = shift_up {
                return Err(error.sent_input(true));
            }
        }
        result.map_err(|error| error.sent_input(true))
    }

    fn type_text(&mut self, text: &str) -> Result<(), AxError> {
        let events = text_to_events(text)?;
        for event in events {
            self.key(event)?;
        }
        // Wait for the guest barrier once, after the whole string, so the
        // replacement capture cannot race the last key.
        self.flush()
    }

    fn flush(&mut self) -> Result<(), AxError> {
        self.dtuhid
            .drain()
            .map_err(|error| input_error(error).sent_input(true))
    }
}

fn input_error(error: CoreError) -> AxError {
    AxError::input_failed(error.to_string())
}

/// A backend for describe-only commands. It never sends input.
#[derive(Debug, Default)]
pub struct NoopInput;

impl InputBackend for NoopInput {
    fn tap(&mut self, _point: Point, _hold: Option<f64>) -> Result<(), AxError> {
        Err(AxError::unsupported_action(
            "this command has no input backend attached",
        ))
    }

    fn key(&mut self, _event: KeyEvent) -> Result<(), AxError> {
        Err(AxError::unsupported_action(
            "this command has no input backend attached",
        ))
    }
}

/// Connects the HID backend on first use so describe-only clients still work
/// when the digitizer is unavailable.
pub struct DeferredInput {
    inner: Result<CoreHidInput, AxError>,
}

impl DeferredInput {
    pub fn new(inner: Result<CoreHidInput, AxError>) -> Self {
        Self { inner }
    }
}

impl InputBackend for DeferredInput {
    fn tap(&mut self, point: Point, hold: Option<f64>) -> Result<(), AxError> {
        match &mut self.inner {
            Ok(input) => input.tap(point, hold),
            Err(error) => Err(error.clone()),
        }
    }

    fn key(&mut self, event: KeyEvent) -> Result<(), AxError> {
        match &mut self.inner {
            Ok(input) => input.key(event),
            Err(error) => Err(error.clone()),
        }
    }

    fn type_text(&mut self, text: &str) -> Result<(), AxError> {
        match &mut self.inner {
            Ok(input) => input.type_text(text),
            Err(error) => Err(error.clone()),
        }
    }

    fn flush(&mut self) -> Result<(), AxError> {
        match &mut self.inner {
            Ok(input) => input.flush(),
            Err(error) => Err(error.clone()),
        }
    }
}

/// Deterministic backend used by unit tests and the `--dry-run` probe.
#[derive(Debug, Default)]
pub struct RecordingInput {
    pub events: Vec<String>,
    pub fail_after: Option<usize>,
}

impl RecordingInput {
    fn record(&mut self, event: String) -> Result<(), AxError> {
        if let Some(limit) = self.fail_after
            && self.events.len() >= limit
        {
            return Err(
                AxError::input_failed("recording backend hit its failure point")
                    .sent_input(!self.events.is_empty()),
            );
        }
        self.events.push(event);
        Ok(())
    }
}

impl InputBackend for RecordingInput {
    fn tap(&mut self, point: Point, hold: Option<f64>) -> Result<(), AxError> {
        self.record(format!("down {:.2},{:.2}", point.x, point.y))?;
        self.record(format!(
            "up {:.2},{:.2} hold={:.2}",
            point.x,
            point.y,
            hold.unwrap_or(DEFAULT_TAP_HOLD.as_secs_f64())
        ))
    }

    fn key(&mut self, event: KeyEvent) -> Result<(), AxError> {
        self.record(format!("key {} shift={}", event.usage, event.shift))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recording_taps_are_down_then_up() {
        let mut input = RecordingInput::default();
        input.tap(Point::new(1.0, 2.0), None).unwrap();
        assert_eq!(input.events.len(), 2);
        assert!(input.events[0].starts_with("down"));
        assert!(input.events[1].starts_with("up"));
    }

    #[test]
    fn a_failure_after_input_still_reports_sent_input() {
        let mut input = RecordingInput {
            fail_after: Some(1),
            ..RecordingInput::default()
        };
        let error = input.tap(Point::new(1.0, 2.0), None).unwrap_err();
        assert!(error.sent_input);
        assert_eq!(error.code, "inputFailed");
    }
}
