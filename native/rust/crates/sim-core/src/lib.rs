//! macOS-only CoreSimulator integration for the Rust simulator helpers.
//!
//! `device` owns the private CoreSimulator object graph. `dtuhid` builds
//! Indigo messages and sends them over the private XPC bridge. `purple`
//! implements the legacy GSEvent orientation message.

pub mod device;
pub mod dtuhid;
pub mod error;
pub mod objc;
pub mod purple;
pub mod raw_device;

pub use device::{DIGITIZER_SERVICE, Device, DeviceInfo, PURPLE_WORKSPACE_SERVICE};
pub use dtuhid::{IndigoButton, IndigoDigitizer, IndigoKeyboard, MessageValue};
pub use error::CoreError;
pub use purple::Orientation;
