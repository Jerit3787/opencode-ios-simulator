use serde_json::{Value, json};

/// Metadata printed by `--protocol-version` and by the first `hello` request.
/// It is always safe to build: it never touches a device or a private API.
#[derive(Debug, Clone, PartialEq)]
pub struct Hello {
    pub version: String,
    pub commit: String,
    pub platform: String,
    pub arch: String,
    pub features: Vec<String>,
    pub scrcpy: Vec<String>,
}

impl Hello {
    pub fn new(version: impl Into<String>, commit: impl Into<String>) -> Self {
        Self {
            version: version.into(),
            commit: commit.into(),
            platform: std::env::consts::OS.to_owned(),
            arch: std::env::consts::ARCH.to_owned(),
            features: crate::default_hid_features(),
            scrcpy: Vec::new(),
        }
    }

    pub fn with_features(mut self, features: Vec<String>) -> Self {
        self.features = features;
        self
    }

    pub fn with_scrcpy(mut self, versions: Vec<String>) -> Self {
        self.scrcpy = versions;
        self
    }

    pub fn to_value(&self) -> Value {
        json!({
            "type": "hello",
            "protocol": crate::PROTOCOL_VERSION,
            "minProtocol": crate::MIN_PROTOCOL_VERSION,
            "version": self.version,
            "commit": self.commit,
            "platform": self.platform,
            "arch": self.arch,
            "features": self.features,
            "scrcpy": self.scrcpy,
        })
    }

    pub fn to_json(&self) -> String {
        self.to_value().to_string()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn includes_the_protocol_and_host() {
        let hello = Hello::new("0.1.0", "abc123").with_scrcpy(vec!["4.0".into()]);
        let value = hello.to_value();
        assert_eq!(value["type"], json!("hello"));
        assert_eq!(value["protocol"], json!(crate::PROTOCOL_VERSION));
        assert_eq!(value["minProtocol"], json!(crate::MIN_PROTOCOL_VERSION));
        assert_eq!(value["version"], json!("0.1.0"));
        assert_eq!(value["commit"], json!("abc123"));
        assert_eq!(value["platform"], json!(std::env::consts::OS));
        assert_eq!(value["arch"], json!(std::env::consts::ARCH));
        assert_eq!(value["scrcpy"], json!(["4.0"]));
        assert!(
            value["features"]
                .as_array()
                .unwrap()
                .contains(&json!("hid.touch"))
        );
    }
}
