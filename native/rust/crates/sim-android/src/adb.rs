//! adb command construction and process execution.
//!
//! The sidecar never implements the adb host protocol. It shells out to the
//! user's `adb` exactly as the TypeScript runtime does, and keeps the argument
//! construction pure so the fake-adb tests can compare it byte for byte.

use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

use thiserror::Error;

use crate::{CLEANUP_TIMEOUT, FORWARD_TIMEOUT, PUSH_TIMEOUT, REMOTE_SERVER, SCRCPY_VERSION};

#[derive(Debug, Clone)]
pub struct Adb {
    executable: PathBuf,
}

#[derive(Debug, Clone)]
pub struct CommandOutput {
    pub code: i32,
    pub stdout: String,
    pub stderr: String,
}

#[derive(Debug, Error)]
pub enum AdbError {
    #[error("could not start {command}: {source}")]
    Spawn {
        command: String,
        #[source]
        source: std::io::Error,
    },
    #[error("adb {action} failed with exit {code}{detail}")]
    Failed {
        action: String,
        code: i32,
        detail: String,
    },
    #[error("adb {action} timed out after {seconds}s")]
    Timeout { action: String, seconds: u64 },
    #[error("adb {action} could not be waited for: {source}")]
    Wait {
        action: String,
        #[source]
        source: std::io::Error,
    },
}

impl Adb {
    pub fn new(executable: impl Into<PathBuf>) -> Self {
        Self {
            executable: executable.into(),
        }
    }

    pub fn executable(&self) -> &Path {
        &self.executable
    }

    pub fn run(&self, args: &[String], timeout: Duration) -> Result<CommandOutput, AdbError> {
        let action = args.join(" ");
        let mut child = Command::new(&self.executable)
            .args(args)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|source| AdbError::Spawn {
                command: self.executable.display().to_string(),
                source,
            })?;

        let deadline = Instant::now() + timeout;
        loop {
            match child.try_wait() {
                Ok(Some(status)) => {
                    let stdout = read_pipe(child.stdout.take());
                    let stderr = read_pipe(child.stderr.take());
                    let code = status.code().unwrap_or(-1);
                    if status.success() {
                        return Ok(CommandOutput {
                            code,
                            stdout,
                            stderr,
                        });
                    }
                    return Err(AdbError::Failed {
                        action,
                        code,
                        detail: if stderr.trim().is_empty() {
                            String::new()
                        } else {
                            format!("\n{}", trim(&stderr))
                        },
                    });
                }
                Ok(None) => {
                    if Instant::now() >= deadline {
                        let _ = child.kill();
                        let _ = child.wait();
                        return Err(AdbError::Timeout {
                            action,
                            seconds: timeout.as_secs(),
                        });
                    }
                    thread::sleep(Duration::from_millis(10));
                }
                Err(source) => {
                    let _ = child.kill();
                    let _ = child.wait();
                    return Err(AdbError::Wait { action, source });
                }
            }
        }
    }

    pub fn push(&self, serial: &str, local: &Path, remote: &str) -> Result<(), AdbError> {
        self.run(&push_args(serial, local, remote), PUSH_TIMEOUT)?;
        Ok(())
    }

    pub fn forward(&self, serial: &str, port: u16, scid: &str) -> Result<(), AdbError> {
        self.run(&forward_args(serial, port, scid), FORWARD_TIMEOUT)?;
        Ok(())
    }

    pub fn remove_forward(&self, serial: &str, port: u16) -> Result<(), AdbError> {
        self.run(&remove_forward_args(serial, port), CLEANUP_TIMEOUT)?;
        Ok(())
    }

    pub fn remove_server(&self, serial: &str, remote: &str) -> Result<(), AdbError> {
        self.run(&remove_server_args(serial, remote), CLEANUP_TIMEOUT)?;
        Ok(())
    }

    pub fn spawn_shell(
        &self,
        serial: &str,
        remote: &str,
        server_args: &[String],
    ) -> Result<Child, AdbError> {
        let args = shell_args(serial, remote, server_args);
        Command::new(&self.executable)
            .args(&args)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|source| AdbError::Spawn {
                command: self.executable.display().to_string(),
                source,
            })
    }
}

pub fn push_args(serial: &str, local: &Path, remote: &str) -> Vec<String> {
    vec![
        "-s".to_owned(),
        serial.to_owned(),
        "push".to_owned(),
        local.display().to_string(),
        remote.to_owned(),
    ]
}

pub fn forward_args(serial: &str, port: u16, scid: &str) -> Vec<String> {
    vec![
        "-s".to_owned(),
        serial.to_owned(),
        "forward".to_owned(),
        format!("tcp:{port}"),
        format!("localabstract:scrcpy_{scid}"),
    ]
}

pub fn remove_forward_args(serial: &str, port: u16) -> Vec<String> {
    vec![
        "-s".to_owned(),
        serial.to_owned(),
        "forward".to_owned(),
        "--remove".to_owned(),
        format!("tcp:{port}"),
    ]
}

/// The scrcpy server's `key=value` options, in the same order as
/// `src/android/scrcpy.ts`.
pub fn scrcpy_server_args(scid: &str, max_size: u32, bitrate: u32, max_fps: u32) -> Vec<String> {
    vec![
        format!("scid={scid}"),
        "log_level=error".to_owned(),
        "audio=false".to_owned(),
        "control=false".to_owned(),
        "cleanup=true".to_owned(),
        "tunnel_forward=true".to_owned(),
        "send_device_meta=false".to_owned(),
        "send_dummy_byte=false".to_owned(),
        format!("max_size={max_size}"),
        format!("video_bit_rate={bitrate}"),
        format!("max_fps={max_fps}"),
    ]
}

pub fn shell_args(serial: &str, remote: &str, server_args: &[String]) -> Vec<String> {
    let mut args = vec![
        "-s".to_owned(),
        serial.to_owned(),
        "shell".to_owned(),
        format!("CLASSPATH={remote}"),
        "app_process".to_owned(),
        "/".to_owned(),
        "com.genymobile.scrcpy.Server".to_owned(),
        SCRCPY_VERSION.to_owned(),
    ];
    args.extend_from_slice(server_args);
    args
}

pub fn remove_server_args(serial: &str, remote: &str) -> Vec<String> {
    vec![
        "-s".to_owned(),
        serial.to_owned(),
        "shell".to_owned(),
        "rm".to_owned(),
        "-f".to_owned(),
        remote.to_owned(),
    ]
}

/// The canonical remote path, exported for tests and callers.
pub fn default_remote_server() -> &'static str {
    REMOTE_SERVER
}

fn read_pipe(pipe: Option<impl Read>) -> String {
    let mut text = String::new();
    if let Some(mut pipe) = pipe {
        let _ = pipe.read_to_string(&mut text);
    }
    text
}

fn trim(text: &str) -> String {
    const LIMIT: usize = 4096;
    let trimmed = text.trim();
    if trimmed.len() <= LIMIT {
        trimmed.to_owned()
    } else {
        let mut end = LIMIT;
        while !trimmed.is_char_boundary(end) {
            end -= 1;
        }
        format!("{}…", &trimmed[..end])
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn push_matches_the_typescript_command() {
        assert_eq!(
            push_args(
                "emulator-5554",
                Path::new("/tmp/scrcpy-server-v5.0.1"),
                REMOTE_SERVER
            ),
            [
                "-s",
                "emulator-5554",
                "push",
                "/tmp/scrcpy-server-v5.0.1",
                "/data/local/tmp/scrcpy-server.jar",
            ]
        );
    }

    #[test]
    fn forward_and_remove_match_the_typescript_command() {
        assert_eq!(
            forward_args("emulator-5554", 40123, "00abcdef"),
            [
                "-s",
                "emulator-5554",
                "forward",
                "tcp:40123",
                "localabstract:scrcpy_00abcdef",
            ]
        );
        assert_eq!(
            remove_forward_args("emulator-5554", 40123),
            ["-s", "emulator-5554", "forward", "--remove", "tcp:40123",]
        );
    }

    #[test]
    fn server_options_match_the_typescript_order() {
        assert_eq!(
            scrcpy_server_args("00abcdef", 1200, 4_000_000, 60),
            [
                "scid=00abcdef",
                "log_level=error",
                "audio=false",
                "control=false",
                "cleanup=true",
                "tunnel_forward=true",
                "send_device_meta=false",
                "send_dummy_byte=false",
                "max_size=1200",
                "video_bit_rate=4000000",
                "max_fps=60",
            ]
        );
    }

    #[test]
    fn shell_command_matches_the_typescript_command() {
        let server = scrcpy_server_args("00abcdef", 1200, 4_000_000, 60);
        let args = shell_args("emulator-5554", REMOTE_SERVER, &server);
        assert_eq!(
            &args[..8],
            [
                "-s",
                "emulator-5554",
                "shell",
                "CLASSPATH=/data/local/tmp/scrcpy-server.jar",
                "app_process",
                "/",
                "com.genymobile.scrcpy.Server",
                "5.0.1",
            ]
        );
        assert_eq!(&args[8..], server);
    }

    #[test]
    fn cleanup_command_matches_the_typescript_command() {
        assert_eq!(
            remove_server_args("emulator-5554", REMOTE_SERVER),
            [
                "-s",
                "emulator-5554",
                "shell",
                "rm",
                "-f",
                "/data/local/tmp/scrcpy-server.jar",
            ]
        );
    }
}
