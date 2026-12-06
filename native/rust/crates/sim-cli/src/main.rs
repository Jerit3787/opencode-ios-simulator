use sim_protocol::PROTOCOL_VERSION;
use sim_protocol::hello::Hello;
use sim_protocol::request::{Operation, RawRequest};
use sim_protocol::response::Response;

const USAGE: &str = "\
opencode-sim-native — OpenCode simulator native helpers

Usage:
  opencode-sim-native --protocol-version   Print the protocol handshake
  opencode-sim-native --help               Show this help
  opencode-sim-native selftest             Check the protocol implementation
  opencode-sim-native hid --udid <udid>    Run the HID command loop
  opencode-sim-native stream --udid <udid> Run the H.264 stream
  opencode-sim-native android scrcpy ...   Run the scrcpy sidecar
  opencode-sim-native accessibility ...    Run the accessibility helper

Still to come:
  duo-screen --udid <udid>
";

#[derive(Debug, Clone, PartialEq, Eq)]
enum Command {
    ProtocolVersion,
    Help,
    SelfTest,
    Hid(Vec<String>),
    Stream(Vec<String>),
    Android(Vec<String>),
    Accessibility(Vec<String>),
    Unsupported(String),
}

fn parse_args(args: impl IntoIterator<Item = String>) -> Command {
    let args: Vec<String> = args.into_iter().collect();
    match args.first().map(String::as_str) {
        None | Some("--help" | "-h") => Command::Help,
        Some("--protocol-version") => Command::ProtocolVersion,
        Some("selftest") => Command::SelfTest,
        Some("hid") => Command::Hid(args[1..].to_vec()),
        Some("stream") => Command::Stream(args[1..].to_vec()),
        Some("android") => match args.get(1).map(String::as_str) {
            Some("scrcpy") => Command::Android(args[2..].to_vec()),
            _ => Command::Unsupported("android".to_owned()),
        },
        Some("accessibility") => Command::Accessibility(args[1..].to_vec()),
        Some(other) => Command::Unsupported(other.to_owned()),
    }
}

fn hello() -> Hello {
    let mut features = sim_protocol::default_hid_features();
    features.push("stream.annexb".to_owned());
    features.push(sim_android::FEATURE_SCRCPY.to_owned());
    features.extend(
        sim_accessibility::protocol::ACCESSIBILITY_FEATURES
            .iter()
            .map(|feature| (*feature).to_owned()),
    );
    Hello::new(env!("CARGO_PKG_VERSION"), git_commit())
        .with_features(features)
        .with_scrcpy(vec![sim_android::SCRCPY_VERSION.to_owned()])
}

fn git_commit() -> String {
    option_env!("GIT_COMMIT").unwrap_or("unknown").to_owned()
}

fn selftest() -> (bool, serde_json::Value) {
    let mut checks = Vec::new();

    let request = RawRequest::parse(r#"{"id":7,"op":"ping"}"#);
    let parsed = request
        .as_ref()
        .is_ok_and(|request| request.operation() == Ok(Operation::Ping));
    checks.push(("parse", parsed));

    let response = Response::ok(7).to_value();
    let serialized =
        response["ok"] == serde_json::json!(true) && response["id"] == serde_json::json!(7);
    checks.push(("response", serialized));

    let ok = checks.iter().all(|(_, passed)| *passed);
    (
        ok,
        serde_json::json!({
            "ok": ok,
            "protocol": PROTOCOL_VERSION,
            "features": hello().features,
            "checks": checks
                .into_iter()
                .collect::<std::collections::BTreeMap<_, _>>(),
        }),
    )
}

fn run(args: impl IntoIterator<Item = String>) -> i32 {
    match parse_args(args) {
        Command::ProtocolVersion => {
            println!("{}", hello().to_json());
            0
        }
        Command::Help => {
            print!("{USAGE}");
            0
        }
        Command::SelfTest => {
            let (ok, report) = selftest();
            println!("{report}");
            if ok { 0 } else { 5 }
        }
        Command::Hid(args) => i32::from(sim_hid::run(args)),
        Command::Stream(args) => i32::from(sim_stream::run(args)),
        Command::Android(args) => i32::from(sim_android::run(args)),
        Command::Accessibility(args) => i32::from(sim_accessibility::cli::run(args)),
        Command::Unsupported(name) => {
            eprintln!(
                "opencode-sim-native: {name} is not implemented in this build; use the legacy helper"
            );
            4
        }
    }
}

fn main() {
    std::process::exit(run(std::env::args().skip(1)));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_metadata_commands() {
        assert_eq!(parse_args(Vec::new()), Command::Help);
        assert_eq!(
            parse_args(vec!["--protocol-version".into()]),
            Command::ProtocolVersion
        );
        assert_eq!(parse_args(vec!["selftest".into()]), Command::SelfTest);
        assert_eq!(
            parse_args(vec!["hid".into(), "--udid".into(), "UDID".into()]),
            Command::Hid(vec!["--udid".into(), "UDID".into()])
        );
        assert_eq!(
            parse_args(vec!["stream".into(), "--udid".into(), "UDID".into()]),
            Command::Stream(vec!["--udid".into(), "UDID".into()])
        );
        assert_eq!(
            parse_args(vec![
                "android".into(),
                "scrcpy".into(),
                "--adb".into(),
                "adb".into()
            ]),
            Command::Android(vec!["--adb".into(), "adb".into()])
        );
        assert_eq!(
            parse_args(vec![
                "accessibility".into(),
                "--udid".into(),
                "UDID".into(),
                "doctor".into()
            ]),
            Command::Accessibility(vec!["--udid".into(), "UDID".into(), "doctor".into()])
        );
        assert_eq!(
            parse_args(vec!["stream".into()]),
            Command::Stream(Vec::new())
        );
        assert_eq!(
            parse_args(vec!["android".into(), "gRPC".into()]),
            Command::Unsupported("android".into())
        );
    }

    #[test]
    fn selftest_passes() {
        let (ok, report) = selftest();
        assert!(ok, "{report}");
        assert_eq!(report["protocol"], serde_json::json!(PROTOCOL_VERSION));
    }

    #[test]
    fn hello_reports_the_implemented_features() {
        let value = hello().to_value();
        assert_eq!(value["protocol"], serde_json::json!(PROTOCOL_VERSION));
        let features = value["features"].as_array().unwrap();
        assert!(features.contains(&serde_json::json!("hid.touch")));
        assert!(features.contains(&serde_json::json!("stream.annexb")));
        assert!(features.contains(&serde_json::json!("android.scrcpy")));
        assert!(features.contains(&serde_json::json!("accessibility.ax")));
        assert_eq!(value["scrcpy"], serde_json::json!(["5.0.1"]));
    }
}
