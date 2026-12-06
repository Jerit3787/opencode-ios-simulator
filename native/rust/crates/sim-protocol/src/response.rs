use serde_json::{Map, Value, json};

/// One line of output from a helper. The legacy TypeScript client only checks
/// `error` and `ready`, so every field here is additive to protocol 0.
#[derive(Debug, Clone, PartialEq)]
pub enum Response {
    Ready {
        transport: String,
        live_touch: bool,
        features: Vec<String>,
    },
    ReadyError {
        error: String,
    },
    Ok {
        id: u64,
    },
    Value {
        id: u64,
        fields: Map<String, Value>,
    },
    Error {
        id: u64,
        code: String,
        message: String,
    },
}

impl Response {
    pub fn ok(id: u64) -> Self {
        Self::Ok { id }
    }

    pub fn error(id: u64, code: impl Into<String>, message: impl Into<String>) -> Self {
        Self::Error {
            id,
            code: code.into(),
            message: message.into(),
        }
    }

    pub fn value(id: u64, fields: Map<String, Value>) -> Self {
        Self::Value { id, fields }
    }

    pub fn to_value(&self) -> Value {
        match self {
            Self::Ready {
                transport,
                live_touch,
                features,
            } => json!({
                "ready": true,
                "transport": transport,
                "liveTouch": live_touch,
                "protocol": crate::PROTOCOL_VERSION,
                "features": features,
            }),
            Self::ReadyError { error } => json!({
                "ready": false,
                "error": error,
            }),
            Self::Ok { id } => json!({
                "id": id,
                "ok": true,
            }),
            Self::Value { id, fields } => {
                let mut object = fields.clone();
                object.insert("id".into(), json!(id));
                object.insert("ok".into(), json!(true));
                Value::Object(object)
            }
            Self::Error { id, code, message } => json!({
                "id": id,
                "ok": false,
                "error": message,
                "code": code,
            }),
        }
    }

    pub fn to_json(&self) -> String {
        self.to_value().to_string()
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn ready_keeps_the_legacy_fields_and_adds_protocol() {
        let value = Response::Ready {
            transport: "dtuhid".into(),
            live_touch: true,
            features: vec!["hid.touch".into()],
        }
        .to_value();
        assert_eq!(value["ready"], json!(true));
        assert_eq!(value["transport"], json!("dtuhid"));
        assert_eq!(value["liveTouch"], json!(true));
        assert_eq!(value["protocol"], json!(crate::PROTOCOL_VERSION));
        assert_eq!(value["features"], json!(["hid.touch"]));
    }

    #[test]
    fn success_is_the_legacy_shape() {
        assert_eq!(Response::ok(7).to_value(), json!({"id": 7, "ok": true}));
    }

    #[test]
    fn values_merge_extra_fields() {
        let mut fields = Map::new();
        fields.insert("degrees".into(), json!(90.0));
        assert_eq!(
            Response::value(3, fields).to_value(),
            json!({"id": 3, "ok": true, "degrees": 90.0})
        );
    }

    #[test]
    fn errors_carry_a_string_and_a_code() {
        let value = Response::error(9, "invalid_request", "tap needs x and y").to_value();
        assert_eq!(value["id"], json!(9));
        assert_eq!(value["ok"], json!(false));
        assert_eq!(value["error"], json!("tap needs x and y"));
        assert_eq!(value["code"], json!("invalid_request"));
    }
}
