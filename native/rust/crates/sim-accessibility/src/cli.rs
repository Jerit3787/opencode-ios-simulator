//! One-shot CLI commands. These are the manual/debug entry points; the
//! TypeScript client uses `serve --stdio`.

use std::io::{self, Read};
use std::process::ExitCode;

use serde_json::{Value, json};

use crate::actions::Session;
use crate::error::{AxError, process_exit_code};
use crate::input::{CoreHidInput, DeferredInput, NoopInput};
use crate::protocol::hello_metadata;
use crate::selector::TargetSelector;
use crate::sys::{AxRuntime, RuntimeSource};

#[derive(Debug, Default)]
pub struct Cli {
    pub command: Option<String>,
    pub udid: Option<String>,
    pub protocol_version: bool,
    pub help: bool,
    pub mode: String,
    pub snapshot_id: Option<String>,
    pub reference: Option<String>,
    pub label: Option<String>,
    pub identifier: Option<String>,
    pub element_type: Option<String>,
    pub hold: Option<f64>,
    pub text: Option<String>,
    pub output: Option<String>,
    pub since_hash: Option<String>,
}

impl Cli {
    pub fn parse(args: impl IntoIterator<Item = String>) -> Result<Self, AxError> {
        let mut cli = Self {
            mode: "agent".into(),
            ..Self::default()
        };
        let mut args = args.into_iter();
        while let Some(argument) = args.next() {
            match argument.as_str() {
                "--protocol-version" => cli.protocol_version = true,
                "-h" | "--help" => cli.help = true,
                "--udid" => cli.udid = Some(next_value(&mut args, "--udid")?),
                "--mode" => cli.mode = next_value(&mut args, "--mode")?,
                "--snapshot-id" | "--snapshotID" | "--snapshotId" => {
                    cli.snapshot_id = Some(next_value(&mut args, "--snapshot-id")?)
                }
                "--ref" => cli.reference = Some(next_value(&mut args, "--ref")?),
                "--label" => cli.label = Some(next_value(&mut args, "--label")?),
                "--id" => cli.identifier = Some(next_value(&mut args, "--id")?),
                "--element-type" => {
                    cli.element_type = Some(next_value(&mut args, "--element-type")?)
                }
                "--hold" => {
                    let value = next_value(&mut args, "--hold")?;
                    cli.hold = Some(
                        value
                            .parse()
                            .map_err(|_| AxError::protocol(format!("invalid --hold {value:?}")))?,
                    );
                }
                "--text" => {
                    let value = next_value(&mut args, "--text")?;
                    cli.text = Some(if value == "-" {
                        let mut text = String::new();
                        io::stdin()
                            .read_to_string(&mut text)
                            .map_err(|error| AxError::protocol(error.to_string()))?;
                        text
                    } else {
                        value
                    });
                }
                "--output" | "--path" => cli.output = Some(next_value(&mut args, "--output")?),
                "--since-hash" => cli.since_hash = Some(next_value(&mut args, "--since-hash")?),
                "--stdio" => {}
                value if value.starts_with('-') => {
                    return Err(AxError::protocol(format!("unknown option {value}")));
                }
                value => {
                    if cli.command.is_some() {
                        return Err(AxError::protocol(format!(
                            "unexpected argument {value:?}; only one command is allowed"
                        )));
                    }
                    cli.command = Some(value.to_owned());
                }
            }
        }
        Ok(cli)
    }

    fn udid(&self) -> Result<&str, AxError> {
        self.udid
            .as_deref()
            .ok_or_else(|| AxError::protocol("--udid is required"))
    }
}

fn next_value(args: &mut impl Iterator<Item = String>, option: &str) -> Result<String, AxError> {
    args.next()
        .ok_or_else(|| AxError::protocol(format!("{option} needs a value")))
}

pub fn run(args: impl IntoIterator<Item = String>) -> ExitCode {
    let cli = match Cli::parse(args) {
        Ok(cli) => cli,
        Err(error) => {
            eprintln!("ios-sim-ax: {error}");
            print_json(&json!({"ok": false, "error": error.to_value()}));
            return ExitCode::from(2);
        }
    };

    if cli.protocol_version {
        let metadata = hello_metadata(
            env!("CARGO_PKG_VERSION"),
            option_env!("GIT_COMMIT").unwrap_or("unknown"),
            cli.udid.as_deref(),
            None,
            None,
            json!({
                "axp": "not_checked",
                "coreSimulator": "not_checked",
                "bootstrap": "not_checked",
            }),
        );
        print_json(&metadata);
        return ExitCode::SUCCESS;
    }

    if cli.help || cli.command.is_none() {
        usage();
        return if cli.help {
            ExitCode::SUCCESS
        } else {
            ExitCode::from(2)
        };
    }

    let command = cli.command.as_deref().unwrap_or_default();
    let result = match command {
        "doctor" => doctor(&cli),
        "describe" => describe(&cli),
        "tap" => tap(&cli),
        "type" => type_text(&cli),
        "screenshot" => screenshot(&cli),
        "serve" => {
            let udid = match cli.udid() {
                Ok(udid) => udid,
                Err(error) => {
                    return fail(&error);
                }
            };
            let code = crate::serve::run(udid);
            return ExitCode::from(u8::try_from(code).unwrap_or(1));
        }
        "hello" => hello(&cli),
        other => Err(AxError::protocol(format!("unknown command {other:?}"))),
    };

    match result {
        Ok(value) => {
            print_json(&value);
            ExitCode::SUCCESS
        }
        Err(error) => fail(&error),
    }
}

fn doctor(cli: &Cli) -> Result<Value, AxError> {
    let runtime = AxRuntime::open(cli.udid()?)?;
    Ok(runtime.doctor())
}

fn describe(cli: &Cli) -> Result<Value, AxError> {
    let runtime = AxRuntime::open(cli.udid()?)?;
    let udid = cli.udid()?.to_owned();
    let mut session = Session::new(RuntimeSource::new(runtime), NoopInput);
    session.enable_persistence(&udid)?;
    let result = session.describe(&cli.mode, cli.since_hash.as_deref(), None, None, None)?;
    if cli.mode == "tree" {
        Ok(result
            .get("tree")
            .cloned()
            .unwrap_or_else(|| result.clone()))
    } else {
        Ok(result
            .get("capture")
            .cloned()
            .unwrap_or_else(|| result.clone()))
    }
}

fn tap(cli: &Cli) -> Result<Value, AxError> {
    let runtime = AxRuntime::open(cli.udid()?)?;
    let udid = cli.udid()?.to_owned();
    let input = DeferredInput::new(CoreHidInput::connect(runtime.device()));
    let mut session = Session::new(RuntimeSource::new(runtime), input);
    session.enable_persistence(&udid)?;
    if let Some(reference) = &cli.reference {
        let Some(snapshot_id) = &cli.snapshot_id else {
            return Err(AxError::protocol(
                "--ref needs --snapshot-id from the preceding describe",
            ));
        };
        session.tap_ref(snapshot_id, reference, cli.hold)
    } else {
        let selector = TargetSelector {
            label: cli.label.clone(),
            identifier: cli.identifier.clone(),
            element_type: cli.element_type.clone(),
        };
        session.tap_selector(&selector, cli.hold)
    }
}

fn type_text(cli: &Cli) -> Result<Value, AxError> {
    let text = cli
        .text
        .as_deref()
        .ok_or_else(|| AxError::protocol("type needs --text"))?;
    let udid = cli.udid()?.to_owned();
    let runtime = AxRuntime::open(cli.udid()?)?;
    let input = DeferredInput::new(CoreHidInput::connect(runtime.device()));
    let mut session = Session::new(RuntimeSource::new(runtime), input);
    session.enable_persistence(&udid)?;
    session.type_text(text, cli.snapshot_id.as_deref())
}

fn screenshot(cli: &Cli) -> Result<Value, AxError> {
    let output = cli
        .output
        .as_deref()
        .ok_or_else(|| AxError::protocol("screenshot needs --output"))?;
    let runtime = AxRuntime::open(cli.udid()?)?;
    let path = crate::screenshot::resolve_output(output)?;
    crate::screenshot::capture(runtime.udid(), &path, runtime.display())
}

fn hello(cli: &Cli) -> Result<Value, AxError> {
    let runtime = AxRuntime::open(cli.udid()?)?;
    let display = serde_json::to_value(runtime.display())
        .map_err(|error| AxError::internal(error.to_string()))?;
    Ok(hello_metadata(
        env!("CARGO_PKG_VERSION"),
        option_env!("GIT_COMMIT").unwrap_or("unknown"),
        Some(runtime.udid()),
        Some(&runtime.display().boot_id),
        Some(&display),
        runtime
            .doctor()
            .get("frameworks")
            .cloned()
            .unwrap_or_else(|| json!({})),
    ))
}

fn fail(error: &AxError) -> ExitCode {
    eprintln!("ios-sim-ax: {error}");
    print_json(&json!({"ok": false, "error": error.to_value()}));
    ExitCode::from(u8::try_from(process_exit_code(error)).unwrap_or(1))
}

fn print_json(value: &Value) {
    match serde_json::to_string(value) {
        Ok(text) => println!("{text}"),
        Err(error) => eprintln!("ios-sim-ax: couldn't serialize output: {error}"),
    }
}

fn usage() {
    eprintln!(
        "usage: ios-sim-ax --udid <udid> <doctor|describe|tap|type|screenshot|serve>\n\
         \n\
         doctor\n\
         describe [--mode tree|agent] [--since-hash <hash>]\n\
         tap --snapshot-id <id> --ref eN\n\
         tap --label <text> [--id <identifier>] [--element-type <role>]\n\
         type --text <US-ASCII>\n\
         screenshot --output <path>\n\
         serve --stdio\n\
         --protocol-version"
    );
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parse(input: &[&str]) -> Result<Cli, AxError> {
        Cli::parse(input.iter().map(|value| (*value).to_owned()))
    }

    #[test]
    fn parses_ref_taps_and_snapshot_ids() {
        let cli = parse(&["--udid", "U", "tap", "--snapshot-id", "S", "--ref", "e12"]).unwrap();
        assert_eq!(cli.command.as_deref(), Some("tap"));
        assert_eq!(cli.snapshot_id.as_deref(), Some("S"));
        assert_eq!(cli.reference.as_deref(), Some("e12"));
    }

    #[test]
    fn parses_label_taps_and_types() {
        let cli = parse(&["--udid", "U", "tap", "--label", "Settings"]).unwrap();
        assert_eq!(cli.label.as_deref(), Some("Settings"));
        let cli = parse(&["--udid", "U", "type", "--text", "general"]).unwrap();
        assert_eq!(cli.text.as_deref(), Some("general"));
    }

    #[test]
    fn missing_values_and_unknown_options_are_errors() {
        assert!(parse(&["--udid"]).is_err());
        assert!(parse(&["--nope"]).is_err());
    }

    #[test]
    fn protocol_version_does_not_need_a_udid() {
        let cli = parse(&["--protocol-version"]).unwrap();
        assert!(cli.protocol_version);
    }
}
