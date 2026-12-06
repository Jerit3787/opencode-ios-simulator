//! macOS-only CoreSimulator integration for the Rust simulator helpers.
//!
//! `device` owns the private CoreSimulator object graph. `display` resolves the
//! main framebuffer IOSurface. `video` converts that surface to NV12 and
//! encodes H.264 with VideoToolbox. `dtuhid` builds Indigo messages and sends
//! them over the private XPC bridge. `purple` implements the legacy GSEvent
//! orientation message.

pub mod device;
pub mod display;
pub mod dtuhid;
pub mod error;
pub mod objc;
pub mod purple;
pub mod raw_device;
pub mod video;

pub use device::{DIGITIZER_SERVICE, Device, DeviceInfo, PURPLE_WORKSPACE_SERVICE};
pub use display::{Display, SurfaceRef};
pub use dtuhid::{IndigoButton, IndigoDigitizer, IndigoKeyboard, MessageValue};
pub use error::CoreError;
pub use purple::Orientation;
pub use video::{CMTime, EncoderConfig, EncoderStats, VideoEncoder, VideoError};
