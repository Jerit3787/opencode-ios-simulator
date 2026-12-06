use sim_xpc::ffi::{
    MACH_MSG_TIMEOUT_NONE, MACH_SEND_MSG, MACH_SEND_TIMEOUT, mach_msg, mach_msg_header_t,
    mach_port_deallocate,
};

use crate::device::{Device, PURPLE_WORKSPACE_SERVICE};
use crate::error::CoreError;

pub use sim_protocol::request::Orientation;

/// The fixed part of the Purple workspace GSEvent message. The 112-byte
/// record matches `FBSimulatorPurpleHID.orientationEvent` on Xcode 27.2; only
/// the remote port and the orientation byte change.
const EVENT_LEN: usize = 112;
const EVENT_SEND_LEN: u32 = 108;
const EVENT_MSGH_ID: i32 = 123;
const EVENT_TYPE_FIELD: u32 = 4;

// The task's own port name. `mach_task_self()` is a macro around this global.
unsafe extern "C" {
    static mach_task_self_: u32;
}

/// Send the GSEvent orientation message to the simulator's workspace port.
pub fn set_orientation(device: &Device, orientation: Orientation) -> Result<(), CoreError> {
    let port = device.lookup(PURPLE_WORKSPACE_SERVICE)?;
    let result = send_orientation_event(port, orientation);
    // The lookup hands us a send right for this one message. Release it even
    // when the send fails.
    // SAFETY: mach_task_self_ is the current task's port name.
    unsafe {
        mach_port_deallocate(mach_task_self_, port);
    }
    result
}

fn send_orientation_event(port: u32, orientation: Orientation) -> Result<(), CoreError> {
    let mut bytes = event_template();
    bytes[8..12].copy_from_slice(&port.to_le_bytes());
    bytes[76..80].copy_from_slice(&raw_value(orientation).to_le_bytes());

    // SAFETY: bytes is a 112-byte buffer; the Mach header is the first 24
    // bytes and EVENT_SEND_LEN stays inside the buffer.
    let result = unsafe {
        mach_msg(
            bytes.as_mut_ptr().cast::<mach_msg_header_t>(),
            MACH_SEND_MSG | MACH_SEND_TIMEOUT,
            EVENT_SEND_LEN,
            0,
            MACH_MSG_TIMEOUT_NONE,
            1_000,
            0,
        )
    };
    if result == 0 {
        Ok(())
    } else {
        Err(CoreError::Mach(format!(
            "mach_msg to {PURPLE_WORKSPACE_SERVICE} returned {result} (0x{result:x})"
        )))
    }
}

fn event_template() -> [u8; EVENT_LEN] {
    let mut bytes = [0_u8; EVENT_LEN];
    bytes[0..4].copy_from_slice(&0x13_u32.to_le_bytes()); // MACH_MSG_TYPE_COPY_SEND
    bytes[4..8].copy_from_slice(&EVENT_SEND_LEN.to_le_bytes());
    // bytes[8..12] is the remote port, filled in per send.
    bytes[20..24].copy_from_slice(&EVENT_MSGH_ID.to_le_bytes());
    bytes[24..28].copy_from_slice(&0x0002_0032_u32.to_le_bytes());
    bytes[72..76].copy_from_slice(&EVENT_TYPE_FIELD.to_le_bytes());
    bytes
}

const fn raw_value(orientation: Orientation) -> u32 {
    match orientation {
        Orientation::Portrait => 1,
        Orientation::PortraitUpsideDown => 2,
        Orientation::LandscapeRight => 3,
        Orientation::LandscapeLeft => 4,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_template_matches_the_observed_gsevent_record() {
        let bytes = event_template();
        assert_eq!(bytes.len(), 112);
        assert_eq!(&bytes[0..4], &[0x13, 0, 0, 0]);
        assert_eq!(&bytes[4..8], &[0x6c, 0, 0, 0]);
        assert_eq!(&bytes[8..12], &[0, 0, 0, 0]);
        assert_eq!(&bytes[20..24], &[0x7b, 0, 0, 0]);
        assert_eq!(&bytes[24..28], &[0x32, 0x00, 0x02, 0x00]);
        assert_eq!(&bytes[72..76], &[4, 0, 0, 0]);
        assert!(bytes[76..].iter().all(|byte| *byte == 0));
    }

    #[test]
    fn orientation_mapping_matches_fbsimulatorcontrol() {
        assert_eq!(raw_value(Orientation::Portrait), 1);
        assert_eq!(raw_value(Orientation::PortraitUpsideDown), 2);
        assert_eq!(raw_value(Orientation::LandscapeRight), 3);
        assert_eq!(raw_value(Orientation::LandscapeLeft), 4);
    }
}
