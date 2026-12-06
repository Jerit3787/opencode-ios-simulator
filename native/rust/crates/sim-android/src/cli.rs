//! Command-line contract for `sim-android-scrcpy`.
//!
//! `--protocol-version` and `--help` are metadata-only: they never touch adb,
//! the server JAR, or a device.

use std::path::PathBuf;

use thiserror::Error;

use crate::{PINNED_SERVER_SHA256, REMOTE_SERVER};

pub const DEFAULT_WIDTH: u32 = 540;
pub const DEFAULT_BITRATE: u32 = 4_000_000;
pub const DEFAULT_MAX_FPS: u32 = 60;

pub const HELP: &str = "\
sim-android-scrcpy - scrcpy 5.0.1 session sidecar for opencode-sim-native

Usage:
  sim-android-scrcpy --serial <serial> --server <jar> [options]
  sim-android-scrcpy --protocol-version
  sim-android-scrcpy --help

Required:
  --serial <serial>          adb serial, for example emulator-5554
  --server <path>            local scrcpy-server-v5.0.1 JAR

Video:
  --width <px>               requested video width (default 540)
  --height <px>              current video height, used for max_size
  --max-size <px>            explicit scrcpy max_size override
  --bitrate <bps>            video bitrate (default 4000000)
  --max-fps <fps>            maximum frame rate (default 60)
  --raw                      write plain Annex-B, without u32 length prefixes

Transport:
  --adb <path>               adb executable (default: adb)
  --remote-server <path>     device JAR path (default: /data/local/tmp/scrcpy-server.jar)
  --server-sha256 <hex>      expected JAR SHA-256 (default: pinned 5.0.1 hash)
  --connect-port <port>      test hook: skip adb forward and connect to this port
  --forward-port <port>      test hook: run adb forward on this port
  --scid <hex>               test hook: fixed scrcpy session id

Protocol:
  --protocol-version         print the sim-protocol hello JSON and exit
  --help                     print this help and exit

Stdout is binary: [u32 big-endian length][H.264 Annex-B access unit], repeated.
With --raw, stdout is plain Annex-B. Diagnostics are NDJSON on stderr, one
JSON object per line. Stdin EOF, SIGINT, and SIGTERM request a clean stop.
Exit codes: 0 clean stop, 2 usage, 3 protocol mismatch, 4 unsupported,
5 initialization failure, 75 temporary failure.
";

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Mode {
    Run(RunOptions),
    ProtocolVersion,
    Help,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RunOptions {
    pub adb: PathBuf,
    pub serial: String,
    pub server: PathBuf,
    pub remote_server: String,
    pub width: u32,
    pub height: Option<u32>,
    pub max_size: Option<u32>,
    pub bitrate: u32,
    pub max_fps: u32,
    pub raw: bool,
    pub connect_port: Option<u16>,
    pub forward_port: Option<u16>,
    pub scid: Option<String>,
    pub expected_sha256: String,
}

impl RunOptions {
    pub fn max_size(&self) -> u32 {
        self.max_size
            .unwrap_or_else(|| self.width.max(self.height.unwrap_or(self.width)))
    }
}

#[derive(Debug, Error, PartialEq, Eq)]
#[error("{0}")]
pub struct CliError(String);

impl CliError {
    fn new(message: impl Into<String>) -> Self {
        Self(message.into())
    }
}

pub fn parse_args<I, S>(args: I) -> Result<Mode, CliError>
where
    I: IntoIterator<Item = S>,
    S: Into<String>,
{
    let args: Vec<String> = args.into_iter().map(Into::into).collect();

    if args
        .iter()
        .any(|arg| arg == "--help" || arg == "-h" || arg == "-?")
    {
        return Ok(Mode::Help);
    }
    if args.iter().any(|arg| arg == "--protocol-version") {
        return Ok(Mode::ProtocolVersion);
    }

    let mut adb = PathBuf::from("adb");
    let mut serial: Option<String> = None;
    let mut server: Option<PathBuf> = None;
    let mut remote_server = REMOTE_SERVER.to_owned();
    let mut width = DEFAULT_WIDTH;
    let mut height = None;
    let mut max_size = None;
    let mut bitrate = DEFAULT_BITRATE;
    let mut max_fps = DEFAULT_MAX_FPS;
    let mut raw = false;
    let mut connect_port = None;
    let mut forward_port = None;
    let mut scid = None;
    let mut expected_sha256 = PINNED_SERVER_SHA256.to_owned();

    let mut index = 0usize;
    while index < args.len() {
        let arg = &args[index];
        let (name, inline) = match arg.split_once('=') {
            Some((name, value)) if name.starts_with("--") => (name, Some(value.to_owned())),
            _ => (arg.as_str(), None),
        };

        match name {
            "--adb" => {
                adb = PathBuf::from(take_value(&args, &mut index, name, inline)?);
            }
            "--serial" => {
                serial = Some(take_value(&args, &mut index, name, inline)?);
            }
            "--server" => {
                server = Some(PathBuf::from(take_value(&args, &mut index, name, inline)?));
            }
            "--remote-server" => {
                remote_server = take_value(&args, &mut index, name, inline)?;
            }
            "--width" => {
                width = parse_u32(name, &take_value(&args, &mut index, name, inline)?)?;
            }
            "--height" => {
                height = Some(parse_u32(
                    name,
                    &take_value(&args, &mut index, name, inline)?,
                )?);
            }
            "--max-size" => {
                max_size = Some(parse_u32(
                    name,
                    &take_value(&args, &mut index, name, inline)?,
                )?);
            }
            "--bitrate" => {
                bitrate = parse_u32(name, &take_value(&args, &mut index, name, inline)?)?;
            }
            "--max-fps" => {
                max_fps = parse_u32(name, &take_value(&args, &mut index, name, inline)?)?;
            }
            "--server-sha256" => {
                expected_sha256 = parse_sha256(&take_value(&args, &mut index, name, inline)?)?;
            }
            "--connect-port" => {
                connect_port = Some(parse_port(
                    name,
                    &take_value(&args, &mut index, name, inline)?,
                )?);
            }
            "--forward-port" => {
                forward_port = Some(parse_port(
                    name,
                    &take_value(&args, &mut index, name, inline)?,
                )?);
            }
            "--scid" => {
                scid = Some(parse_scid(&take_value(&args, &mut index, name, inline)?)?);
            }
            "--raw" => {
                reject_inline(name, inline)?;
                raw = true;
            }
            other => {
                return Err(CliError::new(format!("unknown option {other}")));
            }
        }
        index += 1;
    }

    let serial = serial.ok_or_else(|| CliError::new("--serial is required"))?;
    if serial.trim().is_empty() {
        return Err(CliError::new("--serial must not be empty"));
    }
    let server = server.ok_or_else(|| CliError::new("--server is required"))?;
    if server.as_os_str().is_empty() {
        return Err(CliError::new("--server must not be empty"));
    }
    if remote_server.trim().is_empty() {
        return Err(CliError::new("--remote-server must not be empty"));
    }
    if !(1..=16_384).contains(&width) {
        return Err(CliError::new("--width must be between 1 and 16384"));
    }
    if let Some(height) = height
        && !(1..=16_384).contains(&height)
    {
        return Err(CliError::new("--height must be between 1 and 16384"));
    }
    if let Some(max_size) = max_size
        && !(1..=16_384).contains(&max_size)
    {
        return Err(CliError::new("--max-size must be between 1 and 16384"));
    }
    if !(1..=100_000_000).contains(&bitrate) {
        return Err(CliError::new("--bitrate must be between 1 and 100000000"));
    }
    if !(1..=240).contains(&max_fps) {
        return Err(CliError::new("--max-fps must be between 1 and 240"));
    }
    if connect_port.is_some() && forward_port.is_some() {
        return Err(CliError::new(
            "--connect-port and --forward-port are mutually exclusive",
        ));
    }

    Ok(Mode::Run(RunOptions {
        adb,
        serial,
        server,
        remote_server,
        width,
        height,
        max_size,
        bitrate,
        max_fps,
        raw,
        connect_port,
        forward_port,
        scid,
        expected_sha256,
    }))
}

fn take_value(
    args: &[String],
    index: &mut usize,
    name: &str,
    inline: Option<String>,
) -> Result<String, CliError> {
    if let Some(value) = inline {
        if value.is_empty() {
            return Err(CliError::new(format!("{name} requires a value")));
        }
        return Ok(value);
    }
    *index += 1;
    let value = args
        .get(*index)
        .cloned()
        .ok_or_else(|| CliError::new(format!("{name} requires a value")))?;
    if value.starts_with("--") {
        return Err(CliError::new(format!("{name} requires a value")));
    }
    Ok(value)
}

fn reject_inline(name: &str, inline: Option<String>) -> Result<(), CliError> {
    if let Some(value) = inline {
        return Err(CliError::new(format!(
            "{name} does not take a value (got {value})"
        )));
    }
    Ok(())
}

fn parse_u32(name: &str, value: &str) -> Result<u32, CliError> {
    value.parse::<u32>().map_err(|_| {
        CliError::new(format!(
            "{name} expects a non-negative integer, got {value}"
        ))
    })
}

fn parse_port(name: &str, value: &str) -> Result<u16, CliError> {
    let port = parse_u32(name, value)?;
    u16::try_from(port)
        .ok()
        .filter(|port| *port != 0)
        .ok_or_else(|| CliError::new(format!("{name} expects a port between 1 and 65535")))
}

fn parse_sha256(value: &str) -> Result<String, CliError> {
    let trimmed = value.trim();
    if trimmed.len() != 64 || !trimmed.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return Err(CliError::new(
            "--server-sha256 expects a 64-character hex digest",
        ));
    }
    Ok(trimmed.to_ascii_lowercase())
}

fn parse_scid(value: &str) -> Result<String, CliError> {
    let raw = value
        .strip_prefix("0x")
        .or_else(|| value.strip_prefix("0X"))
        .unwrap_or(value);
    let parsed = u32::from_str_radix(raw, 16)
        .map_err(|_| CliError::new(format!("--scid expects hex, got {value}")))?;
    if parsed == 0 || parsed > 0x7fff_ffff {
        return Err(CliError::new("--scid must be between 1 and 0x7fffffff"));
    }
    Ok(format!("{parsed:08x}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(args: &[&str]) -> RunOptions {
        match parse_args(args.iter().copied()).unwrap() {
            Mode::Run(options) => options,
            other => panic!("expected run mode, got {other:?}"),
        }
    }

    #[test]
    fn parses_the_documented_command_line() {
        let options = run(&[
            "--adb",
            "/sdk/platform-tools/adb",
            "--serial",
            "emulator-5554",
            "--server",
            "/repo/vendor/scrcpy/scrcpy-server-v5.0.1",
            "--width",
            "540",
            "--height",
            "1200",
            "--bitrate",
            "4000000",
            "--max-fps",
            "60",
            "--raw",
        ]);
        assert_eq!(options.adb, PathBuf::from("/sdk/platform-tools/adb"));
        assert_eq!(options.serial, "emulator-5554");
        assert_eq!(
            options.server,
            PathBuf::from("/repo/vendor/scrcpy/scrcpy-server-v5.0.1")
        );
        assert_eq!(options.width, 540);
        assert_eq!(options.height, Some(1200));
        assert_eq!(options.max_size(), 1200);
        assert_eq!(options.bitrate, 4_000_000);
        assert_eq!(options.max_fps, 60);
        assert!(options.raw);
        assert_eq!(options.remote_server, REMOTE_SERVER);
        assert_eq!(options.expected_sha256, PINNED_SERVER_SHA256);
    }

    #[test]
    fn supports_inline_values_and_defaults() {
        let options = run(&[
            "--serial=emulator-5554",
            "--server=/tmp/scrcpy-server-v5.0.1",
        ]);
        assert_eq!(options.adb, PathBuf::from("adb"));
        assert_eq!(options.width, DEFAULT_WIDTH);
        assert_eq!(options.height, None);
        assert_eq!(options.max_size(), DEFAULT_WIDTH);
        assert_eq!(options.bitrate, DEFAULT_BITRATE);
        assert_eq!(options.max_fps, DEFAULT_MAX_FPS);
        assert!(!options.raw);
    }

    #[test]
    fn metadata_modes_do_not_require_device_arguments() {
        assert_eq!(
            parse_args(["--protocol-version"]).unwrap(),
            Mode::ProtocolVersion
        );
        assert_eq!(parse_args(["--help"]).unwrap(), Mode::Help);
        assert_eq!(parse_args(["-h"]).unwrap(), Mode::Help);
        assert_eq!(parse_args(["--serial", "x", "--help"]).unwrap(), Mode::Help);
    }

    #[test]
    fn rejects_missing_and_unknown_arguments() {
        assert!(parse_args(["--serial", "emulator-5554"]).is_err());
        assert!(parse_args(["--server", "/tmp/server"]).is_err());
        assert!(parse_args(["--bogus"]).is_err());
        assert!(parse_args(["--serial"]).is_err());
        assert!(parse_args(["--raw=1", "--serial", "x", "--server", "/s"]).is_err());
    }

    #[test]
    fn rejects_invalid_numbers() {
        assert!(parse_args(["--serial", "x", "--server", "/s", "--width", "0"]).is_err());
        assert!(parse_args(["--serial", "x", "--server", "/s", "--bitrate", "0"]).is_err());
        assert!(parse_args(["--serial", "x", "--server", "/s", "--max-fps", "0"]).is_err());
        assert!(parse_args(["--serial", "x", "--server", "/s", "--connect-port", "0"]).is_err());
        assert!(parse_args(["--serial", "x", "--server", "/s", "--server-sha256", "abc"]).is_err());
    }

    #[test]
    fn rejects_conflicting_test_hooks() {
        assert!(
            parse_args([
                "--serial",
                "x",
                "--server",
                "/s",
                "--connect-port",
                "1234",
                "--forward-port",
                "1235",
            ])
            .is_err()
        );
    }

    #[test]
    fn normalizes_scid() {
        let options = run(&["--serial", "x", "--server", "/s", "--scid", "0x1A"]);
        assert_eq!(options.scid.as_deref(), Some("0000001a"));
        assert!(parse_args(["--serial", "x", "--server", "/s", "--scid", "0"]).is_err());
        assert!(parse_args(["--serial", "x", "--server", "/s", "--scid", "zz"]).is_err());
    }

    #[test]
    fn explicit_max_size_wins() {
        let options = run(&[
            "--serial",
            "x",
            "--server",
            "/s",
            "--width",
            "540",
            "--height",
            "1200",
            "--max-size",
            "800",
        ]);
        assert_eq!(options.max_size(), 800);
    }
}
