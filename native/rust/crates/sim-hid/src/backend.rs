use sim_core::Device;
use sim_core::dtuhid::{Dtuhid, IndigoButton, IndigoDigitizer, IndigoKeyboard};
use sim_core::purple::set_orientation;
use sim_protocol::contact::DigitizerEventType;
use sim_protocol::geometry::Point;
use sim_protocol::request::Orientation;

use crate::{Backend, OpError};

/// The live CoreSimulator/DTUHID implementation used by the binary.
pub struct RealBackend {
    device: Device,
    dtuhid: Dtuhid,
}

impl RealBackend {
    pub fn new(device: Device, dtuhid: Dtuhid) -> Self {
        Self { device, dtuhid }
    }
}

impl Backend for RealBackend {
    fn ping(&mut self) -> Result<(), OpError> {
        if self.dtuhid.is_healthy() {
            Ok(())
        } else {
            Err(OpError::new(
                "transport_unavailable",
                "the DTUHID connection is no longer usable",
            ))
        }
    }

    fn send_touch(
        &mut self,
        event_type: DigitizerEventType,
        point_one: Point,
        point_two: Option<Point>,
    ) -> Result<(), OpError> {
        self.dtuhid
            .send_touch(&IndigoDigitizer::touch(event_type, point_one, point_two))
            .map_err(OpError::from)
    }

    fn button(&mut self, usage_page: u64, usage_code: u64, state: u64) -> Result<(), OpError> {
        self.dtuhid
            .send_button(&IndigoButton::new(usage_page, usage_code, state))
            .map_err(OpError::from)
    }

    fn key(&mut self, usage_code: u32, state: u64) -> Result<(), OpError> {
        self.dtuhid
            .send_keyboard(&IndigoKeyboard::new(usage_code, state))
            .map_err(OpError::from)
    }

    fn orientation(&mut self, orientation: Orientation) -> Result<(), OpError> {
        set_orientation(&self.device, orientation).map_err(OpError::from)
    }

    fn keyboard(&mut self, enabled: bool) -> Result<(), OpError> {
        self.device
            .set_hardware_keyboard_enabled(enabled)
            .map_err(OpError::from)
    }

    fn slow_animations(&mut self, enabled: bool) -> Result<(), OpError> {
        self.device
            .set_slow_animations(enabled)
            .map_err(OpError::from)
    }

    fn flush(&mut self) -> Result<(), OpError> {
        self.dtuhid.drain().map_err(OpError::from)
    }
}
