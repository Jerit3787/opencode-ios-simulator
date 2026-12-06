use thiserror::Error;

/// A request could not be parsed or does not describe a supported operation.
#[derive(Debug, Error, Clone, PartialEq, Eq)]
pub enum ProtocolError {
    #[error("invalid JSON: {0}")]
    InvalidJson(String),
    #[error("request is missing a numeric id")]
    MissingId,
    #[error("request is missing an op")]
    MissingOp,
    #[error("unknown op: {0}")]
    UnknownOp(String),
    #[error("{0}")]
    InvalidField(String),
    #[error("unsupported operation: {0}")]
    Unsupported(String),
    #[error("message is larger than {0} bytes")]
    TooLarge(usize),
    #[error("i/o error: {0}")]
    Io(String),
}

impl ProtocolError {
    /// Stable machine-readable code used in the structured error response.
    pub fn code(&self) -> &'static str {
        match self {
            Self::InvalidJson(_) => "invalid_json",
            Self::MissingId | Self::MissingOp | Self::InvalidField(_) => "invalid_request",
            Self::UnknownOp(_) => "unknown_op",
            Self::Unsupported(_) => "unsupported_op",
            Self::TooLarge(_) => "too_large",
            Self::Io(_) => "io_error",
        }
    }
}

impl From<std::io::Error> for ProtocolError {
    fn from(error: std::io::Error) -> Self {
        Self::Io(error.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn codes_are_stable() {
        assert_eq!(
            ProtocolError::InvalidJson("x".into()).code(),
            "invalid_json"
        );
        assert_eq!(ProtocolError::MissingId.code(), "invalid_request");
        assert_eq!(ProtocolError::UnknownOp("nope".into()).code(), "unknown_op");
        assert_eq!(
            ProtocolError::Unsupported("posture".into()).code(),
            "unsupported_op"
        );
        assert_eq!(ProtocolError::TooLarge(4).code(), "too_large");
    }
}
