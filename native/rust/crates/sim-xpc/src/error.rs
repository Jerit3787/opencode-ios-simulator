use thiserror::Error;

#[derive(Debug, Error, Clone, PartialEq, Eq)]
pub enum XpcError {
    #[error("the XPC symbol {0} is unavailable")]
    SymbolMissing(&'static str),
    #[error("couldn't create an XPC endpoint from the simulator port")]
    EndpointCreationFailed,
    #[error("couldn't create the simulator XPC connection")]
    ConnectionCreationFailed,
    #[error("timed out waiting for the simulator XPC service")]
    Timeout,
    #[error("the simulator XPC service returned an error: {0}")]
    Remote(String),
    #[error("the XPC service is unavailable")]
    ServiceUnavailable,
    #[error("invalid C string for an XPC key or value")]
    InvalidString,
}
