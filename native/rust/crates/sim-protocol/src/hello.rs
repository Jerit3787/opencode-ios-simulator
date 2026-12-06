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

/// Report the protocol name rather than Rust's `macos` constant.
fn platform_name() -> &'static str {
    if cfg!(target_os = "macos") {
        "darwin"
    } else {
        std::env::consts::OS
    }
}

/// Use the architecture names the TypeScript resolver expects.
fn arch_name() -> &'static str {
    match std::env::consts::ARCH {
        "aarch64" => "arm64",
        other => other,
    }
}

impl Hello {
    pub fn new(version: impl Into<String>, commit: impl Into<String>) -> Self {
        Self {
            version: version.into(),
            commit: commit.into(),
            platform: platform_name().to_owned(),
            arch: arch_name().to_owned(),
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
        let hello = Hello::new("0.1.0", "abc123").with_scrcpy(vec!["5.0.1".into()]);
        let value = hello.to_value();
        assert_eq!(value["type"], json!("hello"));
        assert_eq!(value["protocol"], json!(crate::PROTOCOL_VERSION));
        assert_eq!(value["minProtocol"], json!(crate::MIN_PROTOCOL_VERSION));
        assert_eq!(value["version"], json!("0.1.0"));
        assert_eq!(value["commit"], json!("abc123"));
        assert_eq!(
            value["platform"],
            json!(if cfg!(target_os = "macos") {
                "darwin"
            } else {
                std::env::consts::OS
            })
        );
        assert_eq!(
            value["arch"],
            json!(if cfg!(target_arch = "aarch64") {
                "arm64"
            } else {
                std::env::consts::ARCH
            })
        );
        assert_eq!(value["scrcpy"], json!(["5.0.1"]));
        assert!(
            value["features"]
                .as_array()
                .unwrap()
                .contains(&json!("hid.touch"))
        );
    }
}
