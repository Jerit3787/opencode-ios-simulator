use thiserror::Error;

/// A failure from a CoreSimulator call or from the DTUHID transport.
#[derive(Debug, Error, Clone, PartialEq, Eq)]
pub enum CoreError {
    #[error("couldn't resolve the Xcode developer directory: {0}")]
    DeveloperDir(String),
    #[error("couldn't load CoreSimulator.framework from {path}: {message}")]
    FrameworkLoad { path: String, message: String },
    #[error("simulator not found: {0}")]
    DeviceNotFound(String),
    #[error("simulator {udid} is not booted (state: {state})")]
    DeviceNotBooted { udid: String, state: String },
    #[error("CoreSimulator threw an exception: {0}")]
    ObjcException(String),
    #[error("{0}")]
    CoreSimulator(String),
    #[error("the device doesn't respond to {0}")]
    MissingSelector(String),
    #[error("the simulator doesn't expose {service}: {message}")]
    LookupFailed { service: String, message: String },
    #[error("the DTUHID barrier failed: {0}")]
    Barrier(String),
    #[error("mach message failed: {0}")]
    Mach(String),
    #[error(transparent)]
    Xpc(#[from] sim_xpc::XpcError),
    #[error("unsupported operation: {0}")]
    Unsupported(String),
}

impl CoreError {
    /// Stable code for the JSON error response. These are additive to the
    /// legacy string-only error.
    pub const fn code(&self) -> &'static str {
        match self {
            Self::Unsupported(_) => "unsupported_op",
            Self::DeviceNotFound(_) => "device_not_found",
            Self::DeviceNotBooted { .. } => "device_not_booted",
            Self::LookupFailed { .. } | Self::Barrier(_) | Self::Xpc(_) => "transport_unavailable",
            Self::DeveloperDir(_) | Self::FrameworkLoad { .. } => "initialization_failed",
            Self::ObjcException(_) | Self::CoreSimulator(_) | Self::MissingSelector(_) => {
                "device_error"
            }
            Self::Mach(_) => "transport_unavailable",
        }
    }
}
