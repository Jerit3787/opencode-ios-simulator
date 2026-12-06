//! Structured accessibility errors shared by the CLI, the JSONL server, and
//! the action layer.

use serde::Serialize;
use serde_json::Value;
use sim_core::CoreError;

/// One error object as defined by `docs/rust/02-accessibility.md` §5.4.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct AxError {
    pub code: String,
    pub message: String,
    pub retryable: bool,
    #[serde(rename = "sentInput")]
    pub sent_input: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub capture: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub recovery: Option<String>,
}

impl AxError {
    pub fn new(code: impl Into<String>, message: impl Into<String>) -> Self {
        Self {
            code: code.into(),
            message: message.into(),
            retryable: false,
            sent_input: false,
            capture: None,
            recovery: None,
        }
    }

    pub fn retryable(mut self, retryable: bool) -> Self {
        self.retryable = retryable;
        self
    }

    pub fn sent_input(mut self, sent: bool) -> Self {
        self.sent_input = sent;
        self
    }

    pub fn capture(mut self, capture: Value) -> Self {
        self.capture = Some(capture);
        self
    }

    pub fn recovery(mut self, recovery: impl Into<String>) -> Self {
        self.recovery = Some(recovery.into());
        self
    }

    pub fn protocol(message: impl Into<String>) -> Self {
        Self::new("protocolError", message)
    }

    pub fn framework_unavailable(message: impl Into<String>) -> Self {
        Self::new("frameworkUnavailable", message).retryable(true)
    }

    pub fn simulator_not_booted(message: impl Into<String>) -> Self {
        Self::new("simulatorNotBooted", message).retryable(true)
    }

    pub fn accessibility_not_ready(message: impl Into<String>) -> Self {
        Self::new("accessibilityNotReady", message).retryable(true)
    }

    pub fn tree_unavailable(message: impl Into<String>) -> Self {
        Self::new("treeUnavailable", message).retryable(true)
    }

    pub fn observation_failed(message: impl Into<String>) -> Self {
        Self::new("observationFailed", message).retryable(true)
    }

    pub fn snapshot_missing(message: impl Into<String>) -> Self {
        Self::new("snapshotMissing", message).recovery("describe")
    }

    pub fn snapshot_expired(message: impl Into<String>) -> Self {
        Self::new("snapshotExpired", message).recovery("describe")
    }

    pub fn screen_changed(message: impl Into<String>) -> Self {
        Self::new("screenChanged", message)
            .retryable(true)
            .recovery("actFromCapture")
    }

    pub fn target_missing(message: impl Into<String>) -> Self {
        Self::new("targetMissing", message).recovery("describe")
    }

    pub fn target_ambiguous(message: impl Into<String>) -> Self {
        Self::new("targetAmbiguous", message).recovery("narrowSelector")
    }

    pub fn target_covered(message: impl Into<String>) -> Self {
        Self::new("targetCovered", message)
    }

    pub fn unsupported_action(message: impl Into<String>) -> Self {
        Self::new("unsupportedAction", message)
    }

    pub fn unsupported_device(message: impl Into<String>) -> Self {
        Self::new("unsupportedDevice", message).retryable(true)
    }

    pub fn unsupported_text(message: impl Into<String>) -> Self {
        Self::new("unsupportedText", message)
    }

    pub fn unsupported_op(message: impl Into<String>) -> Self {
        Self::new("unsupported_op", message)
    }

    pub fn input_failed(message: impl Into<String>) -> Self {
        Self::new("inputFailed", message)
    }

    pub fn timeout(message: impl Into<String>) -> Self {
        Self::new("timeout", message).retryable(true)
    }

    pub fn response_too_large(message: impl Into<String>) -> Self {
        Self::new("responseTooLarge", message)
    }

    pub fn internal(message: impl Into<String>) -> Self {
        Self::new("internal", message)
    }

    /// Errors that the TypeScript backend may route to AXe. Once input has been
    /// sent, a caller must never replay the action through a fallback.
    pub fn fallback_eligible(&self) -> bool {
        !self.sent_input
            && matches!(
                self.code.as_str(),
                "helperUnavailable"
                    | "frameworkUnavailable"
                    | "unsupportedDevice"
                    | "unsupportedText"
                    | "unsupported_op"
                    | "unsupported_feature"
                    | "not_implemented"
            )
    }

    pub fn to_value(&self) -> Value {
        serde_json::to_value(self).unwrap_or_else(|error| {
            serde_json::json!({
                "code": "internal",
                "message": format!("couldn't serialize an error: {error}"),
                "retryable": false,
                "sentInput": self.sent_input,
            })
        })
    }
}

impl From<CoreError> for AxError {
    fn from(error: CoreError) -> Self {
        match &error {
            CoreError::DeveloperDir(_) | CoreError::FrameworkLoad { .. } => {
                Self::framework_unavailable(error.to_string())
            }
            CoreError::DeviceNotFound(_) | CoreError::DeviceNotBooted { .. } => {
                Self::simulator_not_booted(error.to_string())
            }
            CoreError::MissingSelector(_) => Self::framework_unavailable(error.to_string()),
            CoreError::ObjcException(_) => Self::internal(error.to_string()),
            CoreError::Unsupported(_) => Self::unsupported_op(error.to_string()),
            _ => Self::internal(error.to_string()),
        }
    }
}

impl std::fmt::Display for AxError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(formatter, "{}: {}", self.code, self.message)
    }
}

impl std::error::Error for AxError {}

/// Process exit code for a one-shot command or a failed startup.
pub fn process_exit_code(error: &AxError) -> i32 {
    match error.code.as_str() {
        "protocolError" => 3,
        code if code.starts_with("unsupported") => 4,
        "simulatorNotBooted" | "timeout" | "inputFailed" | "inputIncomplete" => 75,
        "frameworkUnavailable" | "accessibilityNotReady" | "internal" => 5,
        _ => 1,
    }
}
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sent_input_is_serialized_once_in_camel_case() {
        let value = AxError::internal("boom").sent_input(true).to_value();
        assert_eq!(value["sentInput"], true);
        assert!(value.get("sent_input").is_none());
    }

    #[test]
    fn device_failures_map_to_simulator_not_booted() {
        let error: AxError = CoreError::DeviceNotFound("x".into()).into();
        assert_eq!(error.code, "simulatorNotBooted");
        assert!(error.retryable);
        let error: AxError = CoreError::DeviceNotBooted {
            udid: "x".into(),
            state: "Shutdown".into(),
        }
        .into();
        assert_eq!(error.code, "simulatorNotBooted");
    }

    #[test]
    fn framework_and_internal_failures_map_to_the_documented_codes() {
        let error: AxError = CoreError::FrameworkLoad {
            path: "CoreSimulator".into(),
            message: "missing".into(),
        }
        .into();
        assert_eq!(error.code, "frameworkUnavailable");
        assert!(error.fallback_eligible());

        let error: AxError = CoreError::MissingSelector("x".into()).into();
        assert_eq!(error.code, "frameworkUnavailable");

        let error: AxError = CoreError::ObjcException("boom".into()).into();
        assert_eq!(error.code, "internal");

        let error: AxError = CoreError::Unsupported("swipe".into()).into();
        assert_eq!(error.code, "unsupported_op");
        assert!(error.fallback_eligible());
    }

    #[test]
    fn fallback_is_never_allowed_after_input() {
        let mut error = AxError::framework_unavailable("x");
        assert!(error.fallback_eligible());
        error = error.sent_input(true);
        assert!(!error.fallback_eligible());
    }

    #[test]
    fn user_errors_are_not_fallback_eligible() {
        assert!(!AxError::target_ambiguous("x").fallback_eligible());
        assert!(!AxError::snapshot_expired("x").fallback_eligible());
    }

    #[test]
    fn unsupported_text_can_fall_back_before_input() {
        let error = AxError::unsupported_text("non-ASCII");
        assert!(error.fallback_eligible());
        assert!(!error.sent_input);
        assert!(!error.sent_input(true).fallback_eligible());
    }
}
