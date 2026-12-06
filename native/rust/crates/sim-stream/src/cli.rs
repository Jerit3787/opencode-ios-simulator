//! Command-line contract for the drop-in `ios-sim-stream` helper.
//!
//! `src/stream.ts` spawns:
//!
//! ```text
//! ios-sim-stream --udid <udid> --fps 60 --scale <scale> --bitrate <bps>
//!                --format annexb|fmp4
//! ```
//!
//! The legacy Swift helper defaults to fps 30, scale 0.5 (clamped to
//! 0.25...1), bitrate 4 Mbps (clamped to 1...12 Mbps), and Annex-B. Those
//! defaults and clamps are preserved. `--frames` is a test-only extension that
//! stops after N encoded frames.

use thiserror::Error;

pub const DEFAULT_FPS: u32 = 30;
pub const DEFAULT_SCALE: f64 = 0.5;
pub const DEFAULT_BITRATE: u32 = 4_000_000;
pub const MIN_SCALE: f64 = 0.25;
pub const MAX_SCALE: f64 = 1.0;
pub const MIN_BITRATE: u32 = 1_000_000;
pub const MAX_BITRATE: u32 = 12_000_000;
pub const MIN_FPS: u32 = 1;
pub const MAX_FPS: u32 = 120;

pub const USAGE: &str = "\
usage: ios-sim-stream --udid <udid> [--fps 30] [--scale 0.5]
                      [--bitrate 4000000] [--format annexb|fmp4]

  --udid <udid>       booted simulator UDID
  --fps <fps>         capture rate, 1...120 (default 30)
  --scale <scale>     output scale, clamped to 0.25...1 (default 0.5)
  --bitrate <bps>     H.264 average bitrate, clamped to 1...12 Mbps
                      (default 4000000)
  --format <format>   annexb (default) or fmp4
  --frames <count>    test hook: stop after this many encoded frames
  -h, --help          print this help

Stdout is binary: [u32 big-endian length][Annex-B NAL], repeated. Diagnostics
go to stderr. SIGINT, SIGTERM, stdin EOF (when stdin is a pipe), and simulator
shutdown stop the stream cleanly.
";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Format {
    AnnexB,
    Fmp4,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Options {
    pub udid: String,
    pub fps: u32,
    pub scale: f64,
    pub bitrate: u32,
    pub format: Format,
    pub frames: Option<u32>,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Mode {
    Run(Options),
    Help,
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
        .any(|argument| argument == "--help" || argument == "-h")
    {
        return Ok(Mode::Help);
    }

    let mut udid = None;
    let mut fps = DEFAULT_FPS;
    let mut scale = DEFAULT_SCALE;
    let mut bitrate = DEFAULT_BITRATE;
    let mut format = Format::AnnexB;
    let mut frames = None;

    let mut index = 0usize;
    while index < args.len() {
        let argument = &args[index];
        let (name, inline) = match argument.split_once('=') {
            Some((name, value)) if name.starts_with("--") => (name, Some(value.to_owned())),
            _ => (argument.as_str(), None),
        };
        match name {
            "--udid" => {
                let value = take_value(&args, &mut index, name, inline)?;
                if value.trim().is_empty() {
                    return Err(CliError::new("--udid must not be empty"));
                }
                udid = Some(value);
            }
            "--fps" => {
                let value = take_value(&args, &mut index, name, inline)?;
                fps = parse_fps(&value)?;
            }
            "--scale" => {
                let value = take_value(&args, &mut index, name, inline)?;
                scale = parse_scale(&value)?;
            }
            "--bitrate" => {
                let value = take_value(&args, &mut index, name, inline)?;
                bitrate = parse_bitrate(&value)?;
            }
            "--format" => {
                let value = take_value(&args, &mut index, name, inline)?;
                format = match value.as_str() {
                    "annexb" => Format::AnnexB,
                    "fmp4" => Format::Fmp4,
                    other => {
                        return Err(CliError::new(format!(
                            "--format expects annexb or fmp4, got {other}"
                        )));
                    }
                };
            }
            "--frames" => {
                let value = take_value(&args, &mut index, name, inline)?;
                let count = value.parse::<u32>().map_err(|_| {
                    CliError::new(format!("--frames expects a positive integer, got {value}"))
                })?;
                if count == 0 {
                    return Err(CliError::new("--frames must be at least 1"));
                }
                frames = Some(count);
            }
            other => {
                return Err(CliError::new(format!("unknown option {other}")));
            }
        }
        index += 1;
    }

    let udid = udid.ok_or_else(|| CliError::new("--udid is required"))?;
    Ok(Mode::Run(Options {
        udid,
        fps,
        scale,
        bitrate,
        format,
        frames,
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

fn parse_finite(name: &str, value: &str) -> Result<f64, CliError> {
    let parsed = value
        .parse::<f64>()
        .map_err(|_| CliError::new(format!("{name} expects a number, got {value}")))?;
    if !parsed.is_finite() {
        return Err(CliError::new(format!("{name} expects a finite number")));
    }
    Ok(parsed)
}

fn parse_fps(value: &str) -> Result<u32, CliError> {
    let parsed = parse_finite("--fps", value)?;
    if parsed < f64::from(MIN_FPS) || parsed > f64::from(MAX_FPS) {
        return Err(CliError::new(format!(
            "--fps must be between {MIN_FPS} and {MAX_FPS}, got {value}"
        )));
    }
    Ok(parsed.round() as u32)
}

fn parse_scale(value: &str) -> Result<f64, CliError> {
    Ok(parse_finite("--scale", value)?.clamp(MIN_SCALE, MAX_SCALE))
}

fn parse_bitrate(value: &str) -> Result<u32, CliError> {
    let parsed = parse_finite("--bitrate", value)?;
    if parsed < 0.0 {
        return Err(CliError::new(format!(
            "--bitrate must not be negative, got {value}"
        )));
    }
    let clamped = parsed.clamp(f64::from(MIN_BITRATE), f64::from(MAX_BITRATE));
    Ok(clamped.round() as u32)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(args: &[&str]) -> Options {
        match parse_args(args.iter().copied()).unwrap() {
            Mode::Run(options) => options,
            other => panic!("expected run mode, got {other:?}"),
        }
    }

    #[test]
    fn parses_the_typescript_call_site() {
        let options = run(&[
            "--udid",
            "ABC-123",
            "--fps",
            "60",
            "--scale",
            "0.5",
            "--bitrate",
            "4000000",
            "--format",
            "annexb",
        ]);
        assert_eq!(options.udid, "ABC-123");
        assert_eq!(options.fps, 60);
        assert_eq!(options.scale, 0.5);
        assert_eq!(options.bitrate, 4_000_000);
        assert_eq!(options.format, Format::AnnexB);
        assert_eq!(options.frames, None);
    }

    #[test]
    fn applies_the_legacy_defaults() {
        let options = run(&["--udid", "ABC"]);
        assert_eq!(options.fps, DEFAULT_FPS);
        assert_eq!(options.scale, DEFAULT_SCALE);
        assert_eq!(options.bitrate, DEFAULT_BITRATE);
        assert_eq!(options.format, Format::AnnexB);
    }

    #[test]
    fn clamps_scale_and_bitrate_like_the_swift_helper() {
        assert_eq!(run(&["--udid", "x", "--scale", "0.1"]).scale, 0.25);
        assert_eq!(run(&["--udid", "x", "--scale", "20"]).scale, 1.0);
        assert_eq!(run(&["--udid", "x", "--bitrate", "1"]).bitrate, 1_000_000);
        assert_eq!(
            run(&["--udid", "x", "--bitrate", "99999999"]).bitrate,
            12_000_000
        );
    }

    #[test]
    fn supports_inline_values_and_fmp4() {
        let options = run(&[
            "--udid=ABC",
            "--fps=59.94",
            "--scale=0.75",
            "--bitrate=6000000",
            "--format=fmp4",
            "--frames=12",
        ]);
        assert_eq!(options.fps, 60);
        assert_eq!(options.scale, 0.75);
        assert_eq!(options.bitrate, 6_000_000);
        assert_eq!(options.format, Format::Fmp4);
        assert_eq!(options.frames, Some(12));
    }

    #[test]
    fn help_does_not_require_a_udid() {
        assert_eq!(parse_args(["--help"]).unwrap(), Mode::Help);
        assert_eq!(parse_args(["-h"]).unwrap(), Mode::Help);
        assert_eq!(parse_args(["--udid", "x", "--help"]).unwrap(), Mode::Help);
    }

    #[test]
    fn rejects_missing_and_unknown_arguments() {
        assert!(parse_args(Vec::<String>::new()).is_err());
        assert!(parse_args(["--udid"]).is_err());
        assert!(parse_args(["--udid", ""]).is_err());
        assert!(parse_args(["--udid", "x", "--bogus"]).is_err());
        assert!(parse_args(["--udid", "x", "--format", "jpeg"]).is_err());
        assert!(parse_args(["--udid", "x", "--frames", "0"]).is_err());
    }

    #[test]
    fn rejects_invalid_numbers() {
        assert!(parse_args(["--udid", "x", "--fps", "0"]).is_err());
        assert!(parse_args(["--udid", "x", "--fps", "nan"]).is_err());
        assert!(parse_args(["--udid", "x", "--fps", "121"]).is_err());
        assert!(parse_args(["--udid", "x", "--scale", "nope"]).is_err());
        assert!(parse_args(["--udid", "x", "--bitrate", "-1"]).is_err());
    }
}
