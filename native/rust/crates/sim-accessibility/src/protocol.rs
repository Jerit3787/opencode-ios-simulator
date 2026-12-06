//! The `sim-protocol` JSONL envelope and the accessibility operation fields.

use serde::Deserialize;
use serde_json::{Value, json};

use crate::error::AxError;

pub const PROTOCOL_VERSION: u32 = 1;

pub const ACCESSIBILITY_FEATURES: &[&str] = &[
    "accessibility.ax",
    "accessibility.snapshot",
    "accessibility.ref",
    "accessibility.label",
    "accessibility.tree",
    "accessibility.type",
    "accessibility.screenshot",
];

#[derive(Debug, Clone, Deserialize)]
pub struct RawRequest {
    pub id: Option<Value>,
    pub op: String,
    pub protocol: Option<u32>,
    pub client: Option<String>,
    pub mode: Option<String>,
    #[serde(rename = "snapshotID", alias = "snapshotId", alias = "snapshot_id")]
    pub snapshot_id: Option<String>,
    #[serde(rename = "ref")]
    pub reference: Option<String>,
    pub label: Option<String>,
    #[serde(rename = "targetID", alias = "identifier", alias = "elementID")]
    pub target_id: Option<String>,
    pub value: Option<String>,
    #[serde(rename = "elementType", alias = "element_type")]
    pub element_type: Option<String>,
    pub hold: Option<f64>,
    pub text: Option<String>,
    pub path: Option<String>,
    pub output: Option<String>,
    #[serde(rename = "sinceHash", alias = "since_hash")]
    pub since_hash: Option<String>,
    #[serde(rename = "expectedPid", alias = "expected_pid")]
    pub expected_pid: Option<i32>,
    #[serde(rename = "rowOffset", alias = "row_offset")]
    pub row_offset: Option<usize>,
    #[serde(rename = "rowLimit", alias = "row_limit")]
    pub row_limit: Option<usize>,
    pub focus: Option<bool>,
    pub layout: Option<String>,
}

impl RawRequest {
    pub fn parse(line: &str) -> Result<Self, AxError> {
        let request: Self = serde_json::from_str(line)
            .map_err(|error| AxError::protocol(format!("invalid JSON request: {error}")))?;
        if request.op.trim().is_empty() {
            return Err(AxError::protocol("request is missing an op"));
        }
        if let Some(protocol) = request.protocol
            && protocol != PROTOCOL_VERSION
        {
            return Err(AxError::protocol(format!(
                "unsupported protocol {protocol}; this helper speaks protocol {PROTOCOL_VERSION}"
            )));
        }
        Ok(request)
    }

    pub fn id_value(&self) -> Value {
        self.id.clone().unwrap_or_else(|| json!(0))
    }

    pub fn is_op(&self, name: &str) -> bool {
        self.op == name
    }

    pub fn describe_mode(&self) -> &str {
        self.mode.as_deref().unwrap_or("agent")
    }

    pub fn screenshot_path(&self) -> Option<&str> {
        self.output.as_deref().or(self.path.as_deref())
    }
}

pub fn ok(id: Value, result: Value) -> Value {
    json!({
        "id": id,
        "ok": true,
        "protocol": PROTOCOL_VERSION,
        "result": result,
    })
}

pub fn error(id: Value, error: &AxError) -> Value {
    json!({
        "id": id,
        "ok": false,
        "protocol": PROTOCOL_VERSION,
        "error": error.to_value(),
    })
}

pub fn hello_metadata(
    version: &str,
    commit: &str,
    udid: Option<&str>,
    boot_id: Option<&str>,
    display: Option<&Value>,
    frameworks: Value,
) -> Value {
    let hello = sim_protocol::hello::Hello::new(version, commit).with_features(
        ACCESSIBILITY_FEATURES
            .iter()
            .map(|feature| (*feature).to_owned())
            .collect(),
    );
    let mut value = hello.to_value();
    if let Value::Object(object) = &mut value {
        object.insert("minProtocol".into(), json!(PROTOCOL_VERSION));
        if let Some(udid) = udid {
            object.insert("udid".into(), json!(udid));
        }
        if let Some(boot_id) = boot_id {
            object.insert("bootId".into(), json!(boot_id));
        }
        if let Some(display) = display {
            object.insert("display".into(), display.clone());
        }
        object.insert("frameworks".into(), frameworks);
    }
    value
}

pub fn hello_response(id: Value, metadata: Value) -> Value {
    let mut object = match metadata {
        Value::Object(object) => object,
        _ => serde_json::Map::new(),
    };
    object.insert("id".into(), id);
    object.insert("ok".into(), Value::Bool(true));
    object.insert("protocol".into(), json!(PROTOCOL_VERSION));
    Value::Object(object)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_the_documented_request_shape() {
        let request = RawRequest::parse(
            r#"{"id":1,"op":"accessibility.describe","protocol":1,"mode":"agent"}"#,
        )
        .unwrap();
        assert_eq!(request.describe_mode(), "agent");
        assert_eq!(request.id_value(), json!(1));
    }

    #[test]
    fn accepts_both_snapshot_id_spellings() {
        let camel =
            RawRequest::parse(r#"{"id":1,"op":"accessibility.tap","snapshotID":"s","ref":"e1"}"#)
                .unwrap();
        let lower =
            RawRequest::parse(r#"{"id":2,"op":"accessibility.tap","snapshotId":"s","ref":"e1"}"#)
                .unwrap();
        assert_eq!(camel.snapshot_id.as_deref(), Some("s"));
        assert_eq!(lower.snapshot_id.as_deref(), Some("s"));
    }

    #[test]
    fn protocol_mismatch_is_a_protocol_error() {
        let error = RawRequest::parse(r#"{"id":1,"op":"ping","protocol":2}"#).unwrap_err();
        assert_eq!(error.code, "protocolError");
    }

    #[test]
    fn malformed_json_is_a_protocol_error() {
        let error = RawRequest::parse("not json").unwrap_err();
        assert_eq!(error.code, "protocolError");
    }

    #[test]
    fn ok_and_error_keep_the_shared_envelope() {
        let success = ok(json!(3), json!({"pong": true}));
        assert_eq!(success["id"], json!(3));
        assert_eq!(success["ok"], json!(true));
        assert_eq!(success["protocol"], json!(1));
        assert_eq!(success["result"]["pong"], json!(true));

        let failure = error(json!(4), &AxError::target_missing("none"));
        assert_eq!(failure["ok"], json!(false));
        assert_eq!(failure["error"]["code"], json!("targetMissing"));
    }
}
