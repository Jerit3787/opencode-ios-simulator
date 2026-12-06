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

Still to come:
  stream --udid <udid>
  duo-screen --udid <udid>
  accessibility --udid <udid>
  android scrcpy --adb <path> --serial <serial>
";

#[derive(Debug, Clone, PartialEq, Eq)]
enum Command {
    ProtocolVersion,
    Help,
    SelfTest,
    Hid(Vec<String>),
    Unsupported(String),
}

fn parse_args(args: impl IntoIterator<Item = String>) -> Command {
    let args: Vec<String> = args.into_iter().collect();
    match args.first().map(String::as_str) {
        None | Some("--help" | "-h") => Command::Help,
        Some("--protocol-version") => Command::ProtocolVersion,
        Some("selftest") => Command::SelfTest,
        Some("hid") => Command::Hid(args[1..].to_vec()),
        Some(other) => Command::Unsupported(other.to_owned()),
    }
}

fn hello() -> Hello {
    Hello::new(env!("CARGO_PKG_VERSION"), git_commit())
        .with_features(sim_protocol::default_hid_features())
        .with_scrcpy(Vec::new())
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
            parse_args(vec!["stream".into()]),
            Command::Unsupported("stream".into())
        );
    }

    #[test]
    fn selftest_passes() {
        let (ok, report) = selftest();
        assert!(ok, "{report}");
        assert_eq!(report["protocol"], serde_json::json!(PROTOCOL_VERSION));
    }

    #[test]
    fn hello_reports_the_hid_features() {
        let value = hello().to_value();
        assert_eq!(value["protocol"], serde_json::json!(PROTOCOL_VERSION));
        assert!(
            value["features"]
                .as_array()
                .unwrap()
                .contains(&serde_json::json!("hid.touch"))
        );
    }
}
