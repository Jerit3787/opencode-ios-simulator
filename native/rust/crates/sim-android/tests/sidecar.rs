#![cfg(unix)]

//! End-to-end sidecar tests with a fake adb and a local TCP fixture server.
//!
//! These tests never need an emulator, adb server, or the Android SDK. The
//! fake adb logs every argv and sleeps for `app_process`; the sidecar must kill
//! it and remove the forward and remote JAR during teardown.

use std::fs;
use std::io::{Read, Write};
use std::net::{Shutdown, TcpListener};
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdout, Command, ExitStatus, Stdio};
use std::sync::mpsc::{self, Receiver};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde_json::{Value, json};
use sim_android::sha256::sha256_hex;
use sim_android::{REMOTE_SERVER, SCRCPY_VERSION};

const FIXTURE: &[u8] = include_bytes!("fixtures/scrcpy-session.bin");

const CONFIG: &[u8] = &[
    0, 0, 0, 1, 0x67, 0x42, 0x00, 0x1e, 0x95, 0xa8, 0x14, 0x01, 0x6e, 0x40, 0x00, 0x00, 0x03, 0x00,
    0x40, 0x00, 0x00, 0x0c, 0xa3, 0xc4, 0x89, 0xe0, 0, 0, 0, 1, 0x68, 0xce, 0x3c, 0x80,
];
const IDR: &[u8] = &[0, 0, 0, 1, 0x65, 0x88, 0x84, 0x00, 0x0a, 0xf2, 0x7a, 0x0b];
const DELTA: &[u8] = &[0, 0, 0, 1, 0x41, 0x9a, 0x22, 0x11, 0x33];

const FAKE_ADB: &str = r#"#!/bin/sh
set -u
log="${FAKE_ADB_LOG:?FAKE_ADB_LOG is required}"
{
  first=1
  for arg in "$@"; do
    if [ "$first" -eq 1 ]; then
      printf '%s' "$arg"
      first=0
    else
      printf '\t%s' "$arg"
    fi
  done
  printf '\n'
} >> "$log"

case "$*" in
  *" forward --remove "*) ;;
  *" forward "*)
    if [ -n "${FAKE_ADB_FAIL_FORWARD:-}" ]; then
      printf 'fake adb: forward failed\n' >&2
      exit 1
    fi
    ;;
esac

case "$*" in
  *" push "*)
    if [ -n "${FAKE_ADB_FAIL_PUSH:-}" ]; then
      printf 'fake adb: push failed\n' >&2
      exit 1
    fi
    ;;
esac

case "$*" in
  *" app_process "*)
    if [ -n "${FAKE_ADB_PID_FILE:-}" ]; then
      printf '%s\n' "$$" > "$FAKE_ADB_PID_FILE"
    fi
    exec sleep 30
    ;;
esac

exit 0
"#;

struct TestEnv {
    dir: PathBuf,
    adb: PathBuf,
    log: PathBuf,
    pid_file: PathBuf,
    server: PathBuf,
    hash: String,
}

impl TestEnv {
    fn new(name: &str) -> Self {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos();
        let dir = Path::new(env!("CARGO_TARGET_TMPDIR"))
            .join(format!("sim-android-{name}-{}-{nanos}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();

        let adb = dir.join("fake-adb.sh");
        fs::write(&adb, FAKE_ADB).unwrap();
        let mut permissions = fs::metadata(&adb).unwrap().permissions();
        permissions.set_mode(0o755);
        fs::set_permissions(&adb, permissions).unwrap();

        let server = dir.join("scrcpy-server-v5.0.1");
        let server_bytes = b"fake scrcpy server jar for sidecar tests";
        fs::write(&server, server_bytes).unwrap();
        let hash = sha256_hex(server_bytes);

        Self {
            log: dir.join("adb.log"),
            pid_file: dir.join("adb.pid"),
            adb,
            server,
            dir,
            hash,
        }
    }

    fn command(&self) -> Command {
        let mut command = Command::new(env!("CARGO_BIN_EXE_sim-android-scrcpy"));
        command
            .env("FAKE_ADB_LOG", &self.log)
            .env("FAKE_ADB_PID_FILE", &self.pid_file);
        command
    }

    fn base_args(&self) -> Vec<String> {
        vec![
            "--adb".to_owned(),
            self.adb.display().to_string(),
            "--serial".to_owned(),
            "emulator-5554".to_owned(),
            "--server".to_owned(),
            self.server.display().to_string(),
            "--server-sha256".to_owned(),
            self.hash.clone(),
        ]
    }

    fn spawn(&self, args: &[String], envs: &[(&str, &str)]) -> Child {
        let mut command = self.command();
        command
            .args(args)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        for (key, value) in envs {
            command.env(key, value);
        }
        command.spawn().unwrap_or_else(|error| {
            panic!(
                "could not spawn sidecar: {error}\nnot in {}",
                self.dir.display()
            )
        })
    }
}

struct FixtureServer {
    port: u16,
}

impl FixtureServer {
    fn start(bytes: Vec<u8>, hold_open: bool) -> Self {
        Self::start_after(bytes, hold_open, Duration::ZERO)
    }

    fn start_after(bytes: Vec<u8>, hold_open: bool, delay: Duration) -> Self {
        let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let port = listener.local_addr().unwrap().port();
        thread::spawn(move || {
            let Ok((mut socket, _)) = listener.accept() else {
                return;
            };
            thread::sleep(delay);
            for chunk in bytes.chunks(7) {
                if socket.write_all(chunk).is_err() {
                    return;
                }
                let _ = socket.flush();
                thread::sleep(Duration::from_millis(1));
            }
            if hold_open {
                thread::sleep(Duration::from_secs(15));
            } else {
                let _ = socket.shutdown(Shutdown::Both);
            }
        });
        Self { port }
    }

    /// Accept one connection and close it without sending anything, then
    /// accept the sidecar's retry and serve the fixture. This models adb's
    /// `tunnel_forward` listener accepting before the device server is ready.
    fn start_false_accept(bytes: Vec<u8>, hold_open: bool) -> Self {
        let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let port = listener.local_addr().unwrap().port();
        thread::spawn(move || {
            let Ok((first, _)) = listener.accept() else {
                return;
            };
            let _ = first.shutdown(Shutdown::Both);
            drop(first);

            let Ok((mut socket, _)) = listener.accept() else {
                return;
            };
            for chunk in bytes.chunks(7) {
                if socket.write_all(chunk).is_err() {
                    return;
                }
                let _ = socket.flush();
                thread::sleep(Duration::from_millis(1));
            }
            if hold_open {
                thread::sleep(Duration::from_secs(15));
            } else {
                let _ = socket.shutdown(Shutdown::Both);
            }
        });
        Self { port }
    }
}

fn frame_reader(mut stdout: ChildStdout) -> Receiver<Vec<u8>> {
    let (sender, receiver) = mpsc::channel();
    thread::spawn(move || {
        loop {
            let mut header = [0u8; 4];
            if stdout.read_exact(&mut header).is_err() {
                break;
            }
            let length = u32::from_be_bytes(header) as usize;
            let mut payload = vec![0u8; length];
            if stdout.read_exact(&mut payload).is_err() {
                break;
            }
            if sender.send(payload).is_err() {
                break;
            }
        }
    });
    receiver
}

fn next_frame(receiver: &Receiver<Vec<u8>>) -> Vec<u8> {
    receiver
        .recv_timeout(Duration::from_secs(5))
        .expect("timed out waiting for a length-prefixed H.264 access unit")
}

fn wait_for_exit(child: &mut Child, timeout: Duration) -> ExitStatus {
    let deadline = Instant::now() + timeout;
    loop {
        if let Some(status) = child.try_wait().unwrap() {
            return status;
        }
        if Instant::now() >= deadline {
            let _ = child.kill();
            let _ = child.wait();
            panic!("sidecar did not exit within {timeout:?}");
        }
        thread::sleep(Duration::from_millis(20));
    }
}

fn read_stderr(child: &mut Child) -> String {
    let mut text = String::new();
    if let Some(mut stderr) = child.stderr.take() {
        let _ = stderr.read_to_string(&mut text);
    }
    text
}

fn capture_stderr(mut stderr: std::process::ChildStderr) -> StderrCapture {
    let text = Arc::new(Mutex::new(String::new()));
    let target = Arc::clone(&text);
    let handle = thread::spawn(move || {
        use std::io::BufRead;
        let mut reader = std::io::BufReader::new(&mut stderr);
        let mut line = String::new();
        loop {
            line.clear();
            match reader.read_line(&mut line) {
                Ok(0) => break,
                Ok(_) => {
                    let mut captured = target.lock().unwrap();
                    captured.push_str(&line);
                }
                Err(_) => break,
            }
        }
    });
    StderrCapture {
        text,
        handle: Some(handle),
    }
}

struct StderrCapture {
    text: Arc<Mutex<String>>,
    handle: Option<thread::JoinHandle<()>>,
}

impl StderrCapture {
    fn text(&self) -> String {
        self.text.lock().unwrap().clone()
    }

    fn finish(mut self) -> String {
        if let Some(handle) = self.handle.take() {
            let _ = handle.join();
        }
        self.text()
    }
}

fn parse_events(stderr: &str) -> Vec<Value> {
    stderr
        .lines()
        .filter_map(|line| serde_json::from_str(line).ok())
        .collect()
}

fn event<'a>(events: &'a [Value], name: &str) -> &'a Value {
    events
        .iter()
        .find(|event| event.get("event").and_then(Value::as_str) == Some(name))
        .unwrap_or_else(|| panic!("missing {name} event in {events:?}"))
}

fn adb_log(env: &TestEnv) -> Vec<Vec<String>> {
    fs::read_to_string(&env.log)
        .unwrap_or_default()
        .lines()
        .map(|line| line.split('\t').map(str::to_owned).collect())
        .collect()
}

fn assert_cleanup(env: &TestEnv, forwarded_port: Option<u16>, expect_shell: bool) {
    let log = adb_log(env);

    let pushes: Vec<&Vec<String>> = log
        .iter()
        .filter(|line| line.get(2).map(String::as_str) == Some("push"))
        .collect();
    assert_eq!(pushes.len(), 1, "expected one push in {log:?}");
    let push = pushes[0];
    assert_eq!(push.get(3), Some(&env.server.display().to_string()));
    assert_eq!(push.get(4).map(String::as_str), Some(REMOTE_SERVER));

    let shell_starts: Vec<&Vec<String>> = log
        .iter()
        .filter(|line| {
            line.get(2).map(String::as_str) == Some("shell")
                && line.get(4).map(String::as_str) == Some("app_process")
        })
        .collect();
    if expect_shell {
        assert_eq!(shell_starts.len(), 1, "expected one shell start in {log:?}");
        let shell = shell_starts[0];
        assert_eq!(shell.first().map(String::as_str), Some("-s"));
        assert_eq!(shell.get(1).map(String::as_str), Some("emulator-5554"));
        assert_eq!(
            shell.get(3).map(String::as_str),
            Some("CLASSPATH=/data/local/tmp/scrcpy-server.jar")
        );
        assert_eq!(shell.get(5).map(String::as_str), Some("/"));
        assert_eq!(
            shell.get(6).map(String::as_str),
            Some("com.genymobile.scrcpy.Server")
        );
        assert_eq!(shell.get(7).map(String::as_str), Some(SCRCPY_VERSION));
        let options = &shell[8..];
        assert!(
            options.iter().any(|option| {
                option.len() == "scid=".len() + 8
                    && option.starts_with("scid=")
                    && option[5..].bytes().all(|byte| byte.is_ascii_hexdigit())
            }),
            "missing valid scid in {options:?}"
        );
        assert!(options.iter().any(|option| option == "log_level=error"));
        assert!(options.iter().any(|option| option == "audio=false"));
        assert!(options.iter().any(|option| option == "control=false"));
        assert!(options.iter().any(|option| option == "cleanup=true"));
        assert!(options.iter().any(|option| option == "tunnel_forward=true"));
        assert!(
            options
                .iter()
                .any(|option| option == "send_device_meta=false")
        );
        assert!(
            options
                .iter()
                .any(|option| option == "send_dummy_byte=false")
        );
        assert!(options.iter().any(|option| option.starts_with("max_size=")));
        assert!(
            options
                .iter()
                .any(|option| option.starts_with("video_bit_rate="))
        );
        assert!(options.iter().any(|option| option == "max_fps=60"));
    } else {
        assert!(shell_starts.is_empty(), "unexpected shell start in {log:?}");
    }

    let forwards: Vec<&Vec<String>> = log
        .iter()
        .filter(|line| {
            line.get(2).map(String::as_str) == Some("forward")
                && line.get(3).map(String::as_str) != Some("--remove")
        })
        .collect();
    let removes: Vec<&Vec<String>> = log
        .iter()
        .filter(|line| {
            line.get(2).map(String::as_str) == Some("forward")
                && line.get(3).map(String::as_str) == Some("--remove")
        })
        .collect();

    if let Some(port) = forwarded_port {
        assert_eq!(forwards.len(), 1, "expected one forward in {log:?}");
        assert_eq!(
            forwards[0].get(3).map(String::as_str),
            Some(format!("tcp:{port}").as_str())
        );
        let target = forwards[0].get(4).cloned().unwrap_or_default();
        assert!(
            target.starts_with("localabstract:scrcpy_"),
            "unexpected forward target {target}"
        );
        assert_eq!(removes.len(), 1, "expected one forward removal in {log:?}");
        assert_eq!(
            removes[0].get(4).map(String::as_str),
            Some(format!("tcp:{port}").as_str())
        );
    } else {
        assert!(forwards.is_empty(), "unexpected forward in {log:?}");
        assert!(removes.is_empty(), "unexpected forward removal in {log:?}");
    }

    let remote_removals: Vec<&Vec<String>> = log
        .iter()
        .filter(|line| {
            line.get(2).map(String::as_str) == Some("shell")
                && line.get(3).map(String::as_str) == Some("rm")
        })
        .collect();
    assert_eq!(
        remote_removals.len(),
        1,
        "expected one remote JAR removal in {log:?}"
    );
    assert_eq!(remote_removals[0].get(4).map(String::as_str), Some("-f"));
    assert_eq!(
        remote_removals[0].get(5).map(String::as_str),
        Some(REMOTE_SERVER)
    );
}

fn pid_alive(pid: u32) -> bool {
    Command::new("kill")
        .args(["-0", &pid.to_string()])
        .stderr(Stdio::null())
        .status()
        .map(|status| status.success())
        .unwrap_or(false)
}

fn assert_adb_child_gone(env: &TestEnv) {
    let text = fs::read_to_string(&env.pid_file).unwrap_or_default();
    let pid: u32 = text
        .trim()
        .parse()
        .unwrap_or_else(|_| panic!("fake adb did not write a pid to {}", env.pid_file.display()));
    let deadline = Instant::now() + Duration::from_secs(2);
    while pid_alive(pid) {
        if Instant::now() >= deadline {
            panic!("fake adb shell pid {pid} is still alive");
        }
        thread::sleep(Duration::from_millis(20));
    }
}

#[test]
fn streams_fixture_frames_and_cleans_up_on_stdin_eof() {
    let env = TestEnv::new("eof");
    let server = FixtureServer::start(FIXTURE.to_vec(), true);
    let mut args = env.base_args();
    args.extend([
        "--forward-port".to_owned(),
        server.port.to_string(),
        "--width".to_owned(),
        "540".to_owned(),
        "--height".to_owned(),
        "1200".to_owned(),
    ]);
    let mut child = env.spawn(&args, &[]);
    let stderr = capture_stderr(child.stderr.take().unwrap());
    let frames = frame_reader(child.stdout.take().unwrap());

    let first = frames
        .recv_timeout(Duration::from_secs(5))
        .unwrap_or_else(|_| panic!("timed out waiting for frame; stderr:\n{}", stderr.text()));
    let second = frames
        .recv_timeout(Duration::from_secs(5))
        .unwrap_or_else(|_| panic!("timed out waiting for frame; stderr:\n{}", stderr.text()));
    assert_eq!(first, [CONFIG, IDR].concat());
    assert_eq!(second, DELTA);

    drop(child.stdin.take());
    let status = wait_for_exit(&mut child, Duration::from_secs(8));
    let stderr = stderr.finish();
    assert!(
        status.success(),
        "sidecar exited with {status:?}\nstderr:\n{stderr}"
    );

    let events = parse_events(&stderr);
    let hello = event(&events, "hello");
    assert_eq!(hello["protocol"].as_u64(), Some(1));
    assert!(
        hello["features"]
            .as_array()
            .unwrap()
            .contains(&json!("android.scrcpy"))
    );
    assert!(
        hello["scrcpy"]
            .as_array()
            .unwrap()
            .contains(&json!("5.0.1"))
    );

    let ready = event(&events, "ready");
    assert_eq!(ready["codec"], json!("h264"));
    assert_eq!(ready["width"].as_u64(), Some(540));
    assert_eq!(ready["height"].as_u64(), Some(1200));
    assert_eq!(ready["raw"], json!(false));
    assert_eq!(event(&events, "config")["bytes"].as_u64(), Some(34));
    let first_frame = event(&events, "first-frame");
    assert_eq!(first_frame["key"], json!(true));
    assert_eq!(first_frame["bytes"].as_u64(), Some(46));

    assert!(
        events.iter().any(|event| {
            event["event"] == json!("video-size")
                && event["width"].as_u64() == Some(1200)
                && event["height"].as_u64() == Some(540)
        }),
        "missing rotation metadata in {events:?}"
    );

    let stopped = event(&events, "stopped");
    assert_eq!(stopped["reason"], json!("stdin-eof"));
    assert_eq!(stopped["frames"].as_u64(), Some(2));
    assert_eq!(stopped["dropped"].as_u64(), Some(0));
    assert_eq!(stopped["bytes"].as_u64(), Some(55));

    assert_cleanup(&env, Some(server.port), true);
    assert_adb_child_gone(&env);
}

#[test]
fn retries_a_false_accept_before_the_device_server_speaks() {
    let env = TestEnv::new("retry");
    let server = FixtureServer::start_false_accept(FIXTURE.to_vec(), true);
    let mut args = env.base_args();
    args.extend([
        "--connect-port".to_owned(),
        server.port.to_string(),
        "--width".to_owned(),
        "540".to_owned(),
    ]);

    let mut child = env.spawn(&args, &[]);
    let frames = frame_reader(child.stdout.take().unwrap());
    let first = next_frame(&frames);
    let second = next_frame(&frames);
    assert_eq!(first, [CONFIG, IDR].concat());
    assert_eq!(second, DELTA);

    drop(child.stdin.take());
    let status = wait_for_exit(&mut child, Duration::from_secs(8));
    let stderr = read_stderr(&mut child);
    assert!(
        status.success(),
        "sidecar exited with {status:?}\nstderr:\n{stderr}"
    );
    let events = parse_events(&stderr);
    assert_eq!(event(&events, "stopped")["frames"].as_u64(), Some(2));
    assert_cleanup(&env, None, true);
    assert_adb_child_gone(&env);
}

#[test]
fn socket_close_is_temporary_and_still_cleans_up() {
    let env = TestEnv::new("socket-close");
    let server = FixtureServer::start_after(FIXTURE.to_vec(), false, Duration::from_millis(100));
    let mut args = env.base_args();
    args.extend([
        "--connect-port".to_owned(),
        server.port.to_string(),
        "--width".to_owned(),
        "540".to_owned(),
    ]);

    let mut child = env.spawn(&args, &[]);
    let status = wait_for_exit(&mut child, Duration::from_secs(10));
    let stderr = read_stderr(&mut child);
    assert_eq!(
        status.code(),
        Some(75),
        "sidecar exited with {status:?}\nstderr:\n{stderr}"
    );
    let events = parse_events(&stderr);
    let error = event(&events, "error");
    assert_eq!(error["code"], json!("socket_closed"));
    assert_eq!(event(&events, "stopped")["reason"], json!("socket-closed"));
    assert_cleanup(&env, None, true);
    assert_adb_child_gone(&env);
}

#[test]
fn unsupported_codec_exits_four_and_cleans_up() {
    let env = TestEnv::new("h265");
    let server = FixtureServer::start_after(
        0x6832_3635u32.to_be_bytes().to_vec(),
        false,
        Duration::from_millis(300),
    );
    let mut args = env.base_args();
    args.extend([
        "--connect-port".to_owned(),
        server.port.to_string(),
        "--width".to_owned(),
        "540".to_owned(),
    ]);

    let mut child = env.spawn(&args, &[]);
    let status = wait_for_exit(&mut child, Duration::from_secs(10));
    let stderr = read_stderr(&mut child);
    assert_eq!(
        status.code(),
        Some(4),
        "sidecar exited with {status:?}\nstderr:\n{stderr}"
    );
    let events = parse_events(&stderr);
    assert_eq!(event(&events, "error")["code"], json!("unsupported_codec"));
    assert_cleanup(&env, None, true);
    assert_adb_child_gone(&env);
}

#[test]
fn push_failure_exits_five_and_still_removes_the_remote_jar() {
    let env = TestEnv::new("push-fail");
    let mut args = env.base_args();
    args.extend(["--connect-port".to_owned(), "1".to_owned()]);

    let mut child = env.spawn(&args, &[("FAKE_ADB_FAIL_PUSH", "1")]);
    let status = wait_for_exit(&mut child, Duration::from_secs(10));
    let stderr = read_stderr(&mut child);
    assert_eq!(
        status.code(),
        Some(5),
        "sidecar exited with {status:?}\nstderr:\n{stderr}"
    );
    let events = parse_events(&stderr);
    assert_eq!(event(&events, "error")["code"], json!("adb"));
    assert_cleanup(&env, None, false);
}

#[test]
fn forward_failure_exits_five_and_removes_the_forward() {
    let env = TestEnv::new("forward-fail");
    let server = FixtureServer::start(Vec::new(), true);
    let mut args = env.base_args();
    args.extend([
        "--forward-port".to_owned(),
        server.port.to_string(),
        "--width".to_owned(),
        "540".to_owned(),
    ]);

    let mut child = env.spawn(&args, &[("FAKE_ADB_FAIL_FORWARD", "1")]);
    let status = wait_for_exit(&mut child, Duration::from_secs(10));
    let stderr = read_stderr(&mut child);
    assert_eq!(
        status.code(),
        Some(5),
        "sidecar exited with {status:?}\nstderr:\n{stderr}"
    );
    let events = parse_events(&stderr);
    assert_eq!(event(&events, "error")["code"], json!("adb"));
    assert_cleanup(&env, Some(server.port), false);
}

#[test]
fn protocol_version_and_help_never_touch_adb() {
    let env = TestEnv::new("metadata");

    let output = env.command().arg("--protocol-version").output().unwrap();
    assert!(output.status.success());
    let hello: Value = serde_json::from_slice(&output.stdout).unwrap();
    assert_eq!(hello["type"], json!("hello"));
    assert_eq!(hello["protocol"].as_u64(), Some(1));
    assert_eq!(hello["minProtocol"].as_u64(), Some(1));
    assert!(
        hello["features"]
            .as_array()
            .unwrap()
            .contains(&json!("android.scrcpy"))
    );
    assert!(
        hello["scrcpy"]
            .as_array()
            .unwrap()
            .contains(&json!("5.0.1"))
    );
    assert!(!env.log.exists(), "metadata query ran adb");

    let help = env.command().arg("--help").output().unwrap();
    assert!(help.status.success());
    let text = String::from_utf8_lossy(&help.stdout);
    assert!(text.contains("Usage:"));
    assert!(text.contains("--protocol-version"));
    assert!(text.contains("Stdout is binary"));
    assert!(!env.log.exists(), "help ran adb");
}

#[test]
fn usage_errors_exit_two() {
    let env = TestEnv::new("usage");
    let output = env.command().arg("--bogus").output().unwrap();
    assert_eq!(output.status.code(), Some(2));
    assert!(String::from_utf8_lossy(&output.stderr).contains("unknown option"));

    let output = env.command().output().unwrap();
    assert_eq!(output.status.code(), Some(2));
    assert!(String::from_utf8_lossy(&output.stderr).contains("--serial is required"));
}

#[test]
fn sigterm_cleans_up_the_child_and_forward() {
    let env = TestEnv::new("sigterm");
    let server = FixtureServer::start(FIXTURE.to_vec(), true);
    let mut args = env.base_args();
    args.extend([
        "--forward-port".to_owned(),
        server.port.to_string(),
        "--width".to_owned(),
        "540".to_owned(),
    ]);

    let mut child = env.spawn(&args, &[]);
    let frames = frame_reader(child.stdout.take().unwrap());
    let _ = next_frame(&frames);

    let pid = child.id().to_string();
    let status = Command::new("kill")
        .args(["-TERM", &pid])
        .status()
        .expect("kill command");
    assert!(status.success(), "could not send SIGTERM to {pid}");

    let status = wait_for_exit(&mut child, Duration::from_secs(8));
    let stderr = read_stderr(&mut child);
    assert!(
        status.success(),
        "sidecar exited with {status:?}\nstderr:\n{stderr}"
    );
    let events = parse_events(&stderr);
    assert_eq!(event(&events, "stopped")["reason"], json!("signal"));
    assert_cleanup(&env, Some(server.port), true);
    assert_adb_child_gone(&env);
}
