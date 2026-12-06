//! Platform-free protocol shared by the Rust simulator helpers.
//!
//! The helpers speak newline-delimited JSON over stdio. The same types and
//! framing are reused by HID, accessibility, and the multi-call binary's
//! metadata handshake. Nothing in this crate touches macOS or a device.

pub mod contact;
pub mod error;
pub mod geometry;
pub mod hello;
pub mod ndjson;
pub mod request;
pub mod response;

pub const PROTOCOL_VERSION: u32 = 1;
pub const MIN_PROTOCOL_VERSION: u32 = 1;

pub const DEFAULT_MAX_LINE_BYTES: usize = 1024 * 1024;
pub const DEFAULT_SWIPE_DELTA: f64 = 10.0;
pub const DEFAULT_SWIPE_DURATION: f64 = 0.3;
pub const MAX_TOUCH_PATH_MS: f64 = 30_000.0;
pub const MAX_TOUCH_STEP_MS: f64 = 1_000.0;

/// Features implemented by the first HID slice. Posture is intentionally
/// absent: non-Duo devices have no hinge, and Duo posture still uses the
/// simulator-side helper.
pub fn default_hid_features() -> Vec<String> {
    [
        "hid.touch",
        "hid.liveTouch",
        "hid.button",
        "hid.keyboard",
        "hid.keyCombo",
        "hid.orientation",
        "hid.volume",
        "hid.slowAnimations",
    ]
    .into_iter()
    .map(str::to_owned)
    .collect()
}
