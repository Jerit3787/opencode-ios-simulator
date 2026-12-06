//! Stable process errors for `ios-sim-stream`.
//!
//! Exit codes follow the workspace contract: 0 clean stop, 2 usage, 3 protocol
//! or device mismatch, 4 unsupported, 5 initialization failure, and 1 runtime
//! failure. A closed stdout pipe is not an error; the entry point treats it as
//! a clean stop.

use sim_core::{CoreError, VideoError};
use thiserror::Error;

use crate::cli::CliError;
use crate::frame::FrameError;

#[derive(Debug, Error)]
pub enum StreamError {
    #[error("{0}")]
    Usage(#[from] CliError),
    #[error("{0}")]
    Device(#[from] CoreError),
    #[error(
        "fMP4 output isn't implemented by the Rust helper; use --format annexb or the Swift helper"
    )]
    UnsupportedFormat,
    #[error("couldn't initialize the H.264 stream: {0}")]
    Init(String),
    #[error("the H.264 stream stopped: {0}")]
    Runtime(String),
    #[error(transparent)]
    Frame(#[from] FrameError),
    #[error("output failed: {0}")]
    Io(#[from] std::io::Error),
}

impl From<VideoError> for StreamError {
    fn from(error: VideoError) -> Self {
        Self::Init(error.to_string())
    }
}

impl StreamError {
    pub const fn exit_code(&self) -> u8 {
        match self {
            Self::Usage(_) => 2,
            Self::Device(CoreError::DeviceNotFound(_) | CoreError::DeviceNotBooted { .. }) => 3,
            Self::Device(_) => 5,
            Self::UnsupportedFormat => 4,
            Self::Init(_) => 5,
            Self::Runtime(_) | Self::Frame(_) | Self::Io(_) => 1,
        }
    }

    /// `true` when the pane went away. EPIPE is a normal stream end, not a
    /// helper failure.
    pub fn is_client_gone(&self) -> bool {
        match self {
            Self::Io(error) => error.kind() == std::io::ErrorKind::BrokenPipe,
            _ => false,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use sim_core::EncoderConfig;

    #[test]
    fn usage_is_exit_two() {
        let error = StreamError::from(crate::cli::parse_args(["--bogus"]).unwrap_err());
        assert_eq!(error.exit_code(), 2);
        assert!(error.to_string().contains("--bogus"));
    }

    #[test]
    fn missing_and_shutdown_devices_are_exit_three() {
        assert_eq!(
            StreamError::Device(CoreError::DeviceNotFound("x".into())).exit_code(),
            3
        );
        assert_eq!(
            StreamError::Device(CoreError::DeviceNotBooted {
                udid: "x".into(),
                state: "Shutdown".into()
            })
            .exit_code(),
            3
        );
        assert_eq!(
            StreamError::Device(CoreError::CoreSimulator("boom".into())).exit_code(),
            5
        );
    }

    #[test]
    fn fmp4_is_unsupported_not_a_runtime_failure() {
        let error = StreamError::UnsupportedFormat;
        assert_eq!(error.exit_code(), 4);
        assert!(error.to_string().contains("fMP4"));
    }

    #[test]
    fn initialization_and_runtime_failures_are_distinct() {
        let config = EncoderConfig::new(3, 2, 60, 4_000_000).unwrap_err();
        assert_eq!(StreamError::from(config).exit_code(), 5);
        assert_eq!(StreamError::Init("nope".into()).exit_code(), 5);
        assert_eq!(StreamError::Runtime("nope".into()).exit_code(), 1);
    }

    #[test]
    fn broken_pipe_is_a_clean_client_disconnect() {
        let error = StreamError::Io(std::io::Error::new(
            std::io::ErrorKind::BrokenPipe,
            "closed",
        ));
        assert!(error.is_client_gone());
        assert!(!StreamError::Runtime("nope".into()).is_client_gone());
    }
}
