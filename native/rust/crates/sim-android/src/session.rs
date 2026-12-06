//! scrcpy session lifecycle: push, forward, server process, demux, cleanup.
//!
//! The guard order matters. The forwarded socket is closed first so the device
//! server sees a broken pipe, then the local adb shell child is killed, then
//! the forward and remote JAR are removed. `Drop` repeats the same teardown so
//! an early return or panic cannot leave an adb child behind.

use std::collections::VecDeque;
use std::fs::File;
use std::io::{self, BufRead, BufReader, Read, Write};
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::path::PathBuf;
use std::process::Child;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use thiserror::Error;

use crate::adb::{self, Adb, AdbError};
use crate::cli::RunOptions;
use crate::events::EventSink;
use crate::h264;
use crate::protocol::{self, Handshake, ProtocolError, ScrcpyStream, StreamEvent};
use crate::signal;
use crate::{CONNECT_TIMEOUT, READ_TIMEOUT, sha256};

const MAX_SERVER_LOG_LINES: usize = 40;
const MAX_ERROR_DETAIL_BYTES: usize = 4096;

#[derive(Debug, Clone)]
pub struct SessionConfig {
    pub adb: PathBuf,
    pub serial: String,
    pub server: PathBuf,
    pub remote_server: String,
    pub width: u32,
    pub height: Option<u32>,
    pub max_size: u32,
    pub bitrate: u32,
    pub max_fps: u32,
    pub raw: bool,
    pub connect_port: Option<u16>,
    pub forward_port: Option<u16>,
    pub scid: Option<String>,
    pub expected_sha256: String,
}

impl From<&RunOptions> for SessionConfig {
    fn from(options: &RunOptions) -> Self {
        Self {
            adb: options.adb.clone(),
            serial: options.serial.clone(),
            server: options.server.clone(),
            remote_server: options.remote_server.clone(),
            width: options.width,
            height: options.height,
            max_size: options.max_size(),
            bitrate: options.bitrate,
            max_fps: options.max_fps,
            raw: options.raw,
            connect_port: options.connect_port,
            forward_port: options.forward_port,
            scid: options.scid.clone(),
            expected_sha256: options.expected_sha256.clone(),
        }
    }
}

#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
pub struct RunStats {
    pub frames: u64,
    pub dropped: u64,
    pub bytes: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StopReason {
    Requested,
    SocketClosed,
    BrokenPipe,
}

impl StopReason {
    fn label(self) -> &'static str {
        match self {
            Self::Requested => {
                if signal::signal_requested() {
                    "signal"
                } else if signal::stdin_eof() {
                    "stdin-eof"
                } else {
                    "stopped"
                }
            }
            Self::SocketClosed => "socket-closed",
            Self::BrokenPipe => "stdout-closed",
        }
    }
}

#[derive(Debug, Error)]
pub enum AndroidError {
    #[error("{0}")]
    Usage(String),
    #[error("stopped")]
    Stopped,
    #[error("could not read server jar {path}: {source}")]
    ServerRead {
        path: String,
        #[source]
        source: io::Error,
    },
    #[error("server jar hash mismatch: expected {expected}, got {actual}")]
    HashMismatch { expected: String, actual: String },
    #[error(transparent)]
    Adb(#[from] AdbError),
    #[error(transparent)]
    Protocol(#[from] ProtocolError),
    #[error("scrcpy server exited before the video socket was ready: {detail}")]
    ServerExited { detail: String },
    #[error("timed out after {seconds}s waiting for scrcpy at 127.0.0.1:{port}{detail}")]
    ConnectTimeout {
        port: u16,
        seconds: u64,
        detail: String,
    },
    #[error("scrcpy video socket closed{detail}")]
    SocketClosed { detail: String },
    #[error("stdout closed")]
    BrokenPipe,
    #[error("temporary failure: {0}")]
    Temporary(String),
    #[error("I/O error: {0}")]
    Io(#[from] io::Error),
}

impl AndroidError {
    pub fn exit_code(&self) -> u8 {
        match self {
            Self::Usage(_) => crate::EXIT_USAGE,
            Self::Stopped | Self::BrokenPipe => crate::EXIT_OK,
            Self::Protocol(error) => match error {
                ProtocolError::UnsupportedCodec(_) | ProtocolError::Disabled => {
                    crate::EXIT_UNSUPPORTED
                }
                ProtocolError::Configuration => crate::EXIT_INIT,
                ProtocolError::Stopped => crate::EXIT_OK,
                _ => crate::EXIT_TEMPORARY,
            },
            Self::ServerRead { .. }
            | Self::HashMismatch { .. }
            | Self::Adb(_)
            | Self::ServerExited { .. }
            | Self::ConnectTimeout { .. }
            | Self::Io(_) => crate::EXIT_INIT,
            Self::SocketClosed { .. } | Self::Temporary(_) => crate::EXIT_TEMPORARY,
        }
    }

    pub fn code(&self) -> &'static str {
        match self {
            Self::Usage(_) => "usage",
            Self::Stopped => "stopped",
            Self::ServerRead { .. } => "server_read",
            Self::HashMismatch { .. } => "server_hash_mismatch",
            Self::Adb(_) => "adb",
            Self::Protocol(error) => match error {
                ProtocolError::Disabled => "stream_disabled",
                ProtocolError::Configuration => "stream_configuration",
                ProtocolError::UnsupportedCodec(_) => "unsupported_codec",
                ProtocolError::PacketTooLarge(_) => "packet_too_large",
                ProtocolError::EmptyPacket => "empty_packet",
                ProtocolError::Truncated => "truncated",
                ProtocolError::ExpectedSession => "expected_session",
                ProtocolError::Timeout => "handshake_timeout",
                ProtocolError::Stopped => "stopped",
                ProtocolError::Io(_) => "io",
            },
            Self::ServerExited { .. } => "server_exited",
            Self::ConnectTimeout { .. } => "connect_timeout",
            Self::SocketClosed { .. } => "socket_closed",
            Self::BrokenPipe => "broken_pipe",
            Self::Temporary(_) => "temporary",
            Self::Io(_) => "io",
        }
    }
}

pub struct Session {
    config: SessionConfig,
    adb: Adb,
    scid: String,
    stop: Arc<AtomicBool>,
    child: Option<Child>,
    child_logs: Arc<Mutex<VecDeque<String>>>,
    drain_threads: Vec<JoinHandle<()>>,
    socket: Option<TcpStream>,
    forward_port: Option<u16>,
    forward_attempted: bool,
    push_attempted: bool,
    stopped: bool,
    handshake: Option<Handshake>,
}

impl Session {
    /// Start a session with the process signal handlers and stdin watcher.
    pub fn start(config: SessionConfig) -> Result<Self, AndroidError> {
        signal::install();
        let stop = Arc::new(AtomicBool::new(false));
        signal::watch_signals(Arc::clone(&stop));
        signal::watch_stdin(Arc::clone(&stop));
        Self::start_with_stop(config, stop)
    }

    /// Start a session with an injected stop token. Used by embedders and
    /// tests that do not want the process-global stdin watcher.
    pub fn start_with_stop(
        config: SessionConfig,
        stop: Arc<AtomicBool>,
    ) -> Result<Self, AndroidError> {
        let adb = Adb::new(config.adb.clone());
        let scid = config.scid.clone().unwrap_or_else(random_scid);
        let mut session = Self {
            config,
            adb,
            scid,
            stop,
            child: None,
            child_logs: Arc::new(Mutex::new(VecDeque::new())),
            drain_threads: Vec::new(),
            socket: None,
            forward_port: None,
            forward_attempted: false,
            push_attempted: false,
            stopped: false,
            handshake: None,
        };
        session.prepare()?;
        Ok(session)
    }

    pub fn scid(&self) -> &str {
        &self.scid
    }

    pub fn handshake(&self) -> Option<&Handshake> {
        self.handshake.as_ref()
    }

    /// Stream access units until stdin EOF, a signal, stdout closure, or the
    /// device socket closes. Cleanup has completed by the time this returns.
    pub fn run<W: Write, E: Write>(
        mut self,
        out: &mut W,
        events: &mut EventSink<E>,
    ) -> Result<RunStats, AndroidError> {
        let Some(handshake) = self.handshake.take() else {
            let error = AndroidError::Temporary("session handshake missing".to_owned());
            let _ = events.error(error.code(), &error.to_string());
            let _ = self.stop();
            return Err(error);
        };

        let mut stats = RunStats::default();
        let outcome = self.stream_loop(handshake, out, events, &mut stats);
        let warnings = self.stop();
        for warning in warnings {
            let _ = events.warning(&warning);
        }

        match outcome {
            Ok(StopReason::Requested) => {
                let _ = events.stopped(
                    StopReason::Requested.label(),
                    stats.frames,
                    stats.dropped,
                    stats.bytes,
                );
                Ok(stats)
            }
            Ok(StopReason::BrokenPipe) => {
                let _ = events.stopped(
                    StopReason::BrokenPipe.label(),
                    stats.frames,
                    stats.dropped,
                    stats.bytes,
                );
                Ok(stats)
            }
            Ok(StopReason::SocketClosed) => {
                let error = AndroidError::SocketClosed {
                    detail: self.logs_detail(),
                };
                let _ = events.error(error.code(), &error.to_string());
                let _ = events.stopped(
                    StopReason::SocketClosed.label(),
                    stats.frames,
                    stats.dropped,
                    stats.bytes,
                );
                Err(error)
            }
            Err(AndroidError::BrokenPipe) => {
                let _ = events.stopped(
                    StopReason::BrokenPipe.label(),
                    stats.frames,
                    stats.dropped,
                    stats.bytes,
                );
                Ok(stats)
            }
            Err(error) => {
                if error.exit_code() != crate::EXIT_OK {
                    let _ = events.error(error.code(), &error.to_string());
                }
                let _ = events.stopped("error", stats.frames, stats.dropped, stats.bytes);
                Err(error)
            }
        }
    }

    fn prepare(&mut self) -> Result<(), AndroidError> {
        self.check_stop()?;
        self.verify_server()?;
        self.check_stop()?;

        self.push_attempted = true;
        self.adb.push(
            &self.config.serial,
            &self.config.server,
            &self.config.remote_server,
        )?;
        self.check_stop()?;

        let port = if let Some(port) = self.config.connect_port {
            port
        } else {
            let port = self
                .config
                .forward_port
                .map_or_else(free_loopback_port, Ok)?;
            self.forward_attempted = true;
            self.forward_port = Some(port);
            self.adb.forward(&self.config.serial, port, &self.scid)?;
            port
        };
        self.check_stop()?;

        self.spawn_server()?;
        self.check_stop()?;
        self.connect_and_handshake(port)?;
        Ok(())
    }

    fn verify_server(&self) -> Result<(), AndroidError> {
        let actual = sha256::file_sha256_hex(&self.config.server).map_err(|source| {
            AndroidError::ServerRead {
                path: self.config.server.display().to_string(),
                source,
            }
        })?;
        if !sha256::hex_eq(&actual, &self.config.expected_sha256) {
            return Err(AndroidError::HashMismatch {
                expected: self.config.expected_sha256.clone(),
                actual,
            });
        }
        Ok(())
    }

    fn spawn_server(&mut self) -> Result<(), AndroidError> {
        let server_args = adb::scrcpy_server_args(
            &self.scid,
            self.config.max_size,
            self.config.bitrate,
            self.config.max_fps,
        );
        let mut child = self.adb.spawn_shell(
            &self.config.serial,
            &self.config.remote_server,
            &server_args,
        )?;
        let stdout = child.stdout.take();
        let stderr = child.stderr.take();
        self.child = Some(child);

        if let Some(stdout) = stdout {
            self.drain_threads
                .push(spawn_drain(stdout, "stdout", Arc::clone(&self.child_logs)));
        }
        if let Some(stderr) = stderr {
            self.drain_threads
                .push(spawn_drain(stderr, "stderr", Arc::clone(&self.child_logs)));
        }
        Ok(())
    }

    fn connect_and_handshake(&mut self, port: u16) -> Result<(), AndroidError> {
        let address = SocketAddr::from(([127, 0, 0, 1], port));
        let deadline = Instant::now() + CONNECT_TIMEOUT;
        let mut last_error: Option<String> = None;

        loop {
            self.check_stop()?;
            if let Some(detail) = self.child_exit_detail() {
                return Err(AndroidError::ServerExited { detail });
            }
            if Instant::now() >= deadline {
                let last = last_error
                    .map(|error| format!("\nlast error: {error}"))
                    .unwrap_or_default();
                return Err(AndroidError::ConnectTimeout {
                    port,
                    seconds: CONNECT_TIMEOUT.as_secs(),
                    detail: format!("{last}{}", self.logs_detail()),
                });
            }

            let mut socket = match TcpStream::connect_timeout(&address, Duration::from_millis(250))
            {
                Ok(socket) => socket,
                Err(error) => {
                    last_error = Some(format!("connect: {error}"));
                    thread::sleep(Duration::from_millis(100));
                    continue;
                }
            };
            let _ = socket.set_nodelay(true);
            socket.set_read_timeout(Some(READ_TIMEOUT))?;

            match protocol::read_handshake_until(&mut socket, self.stop.as_ref(), Some(deadline)) {
                Ok(handshake) => {
                    self.socket = Some(socket);
                    self.handshake = Some(handshake);
                    return Ok(());
                }
                Err(ProtocolError::Stopped) => return Err(AndroidError::Stopped),
                Err(
                    error @ (ProtocolError::UnsupportedCodec(_)
                    | ProtocolError::Disabled
                    | ProtocolError::Configuration),
                ) => return Err(AndroidError::Protocol(error)),
                Err(error) => {
                    // A tunnel_forward socket can be accepted by adb before the
                    // device-side server is listening. Drop this connection and
                    // retry until the shared deadline.
                    last_error = Some(error.to_string());
                    drop(socket);
                    thread::sleep(Duration::from_millis(100));
                }
            }
        }
    }

    fn stream_loop<W: Write, E: Write>(
        &mut self,
        handshake: Handshake,
        out: &mut W,
        events: &mut EventSink<E>,
        stats: &mut RunStats,
    ) -> Result<StopReason, AndroidError> {
        let socket = self
            .socket
            .take()
            .ok_or_else(|| AndroidError::Temporary("video socket is missing".to_owned()))?;
        let mut stream = ScrcpyStream::new(socket, Arc::clone(&self.stop));

        event(events.ready(handshake.width, handshake.height, self.config.raw))?;
        event(events.video_size(handshake.width, handshake.height, handshake.client_resized))?;

        let mut config = Vec::new();
        let mut first_frame = false;

        loop {
            if self.stop.load(Ordering::SeqCst) {
                drop_pending_config(&mut config, stats, events)?;
                return Ok(StopReason::Requested);
            }

            match stream.next_event() {
                Ok(StreamEvent::Session(session)) => {
                    event(events.video_size(
                        session.width,
                        session.height,
                        session.client_resized,
                    ))?;
                }
                Ok(StreamEvent::Media(media, payload)) => {
                    if media.config {
                        if !config.is_empty() {
                            event(events.warning(
                                "replacing a codec config that was not merged into a frame",
                            ))?;
                        }
                        config = payload;
                        event(events.config(config.len()))?;
                        continue;
                    }

                    let key = media.key;
                    let written =
                        match h264::write_access_unit(out, &config, &payload, self.config.raw) {
                            Ok(written) => written,
                            Err(error) if error.kind() == io::ErrorKind::BrokenPipe => {
                                config.clear();
                                return Ok(StopReason::BrokenPipe);
                            }
                            Err(error) => {
                                return Err(AndroidError::Temporary(format!(
                                    "could not write stdout: {error}"
                                )));
                            }
                        };
                    config.clear();
                    if let Err(error) = out.flush() {
                        if error.kind() == io::ErrorKind::BrokenPipe {
                            return Ok(StopReason::BrokenPipe);
                        }
                        return Err(AndroidError::Temporary(format!(
                            "could not flush stdout: {error}"
                        )));
                    }
                    stats.frames += 1;
                    stats.bytes += written;
                    if !first_frame {
                        first_frame = true;
                        event(events.first_frame(key, written))?;
                    }
                }
                Ok(StreamEvent::Dropped { bytes, reason }) => {
                    stats.dropped += 1;
                    event(events.dropped(reason.as_str(), bytes))?;
                }
                Ok(StreamEvent::Eof) => {
                    drop_pending_config(&mut config, stats, events)?;
                    return Ok(StopReason::SocketClosed);
                }
                Err(ProtocolError::Stopped) => {
                    drop_pending_config(&mut config, stats, events)?;
                    return Ok(StopReason::Requested);
                }
                Err(error) => return Err(AndroidError::Protocol(error)),
            }
        }
    }

    fn check_stop(&self) -> Result<(), AndroidError> {
        if self.stop.load(Ordering::SeqCst) {
            Err(AndroidError::Stopped)
        } else {
            Ok(())
        }
    }

    fn child_exit_detail(&mut self) -> Option<String> {
        let status = {
            let child = self.child.as_mut()?;
            child.try_wait().ok().flatten()
        }?;
        Some(format!("{status}{}", self.logs_detail()))
    }

    fn logs_detail(&self) -> String {
        let logs = self
            .child_logs
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        if logs.is_empty() {
            return String::new();
        }

        let mut detail = String::from("\nserver output:");
        for line in logs.iter().rev().take(10).rev() {
            detail.push_str("\n  ");
            detail.push_str(line);
        }
        if detail.len() > MAX_ERROR_DETAIL_BYTES {
            let mut end = MAX_ERROR_DETAIL_BYTES;
            while !detail.is_char_boundary(end) {
                end -= 1;
            }
            detail.truncate(end);
            detail.push('…');
        }
        detail
    }

    /// Stop the session and return cleanup warnings. Idempotent.
    fn stop(&mut self) -> Vec<String> {
        if self.stopped {
            return Vec::new();
        }
        self.stopped = true;
        let mut warnings = Vec::new();

        if let Some(socket) = self.socket.take() {
            let _ = socket.shutdown(std::net::Shutdown::Both);
        }

        if let Some(mut child) = self.child.take() {
            match child.try_wait() {
                Ok(Some(_)) => {}
                _ => {
                    if let Err(error) = child.kill()
                        && error.kind() != io::ErrorKind::InvalidInput
                    {
                        warnings.push(format!("could not stop the adb shell child: {error}"));
                    }
                }
            }
            let _ = child.wait();
        }

        for handle in self.drain_threads.drain(..) {
            let _ = handle.join();
        }

        if self.forward_attempted
            && let Some(port) = self.forward_port
            && let Err(error) = self.adb.remove_forward(&self.config.serial, port)
        {
            warnings.push(format!("could not remove the adb forward: {error}"));
        }
        if self.push_attempted
            && let Err(error) = self
                .adb
                .remove_server(&self.config.serial, &self.config.remote_server)
        {
            warnings.push(format!("could not remove the remote server jar: {error}"));
        }
        warnings
    }
}

impl Drop for Session {
    fn drop(&mut self) {
        let _ = self.stop();
    }
}

fn event(result: io::Result<()>) -> Result<(), AndroidError> {
    result.map_err(|error| {
        if error.kind() == io::ErrorKind::BrokenPipe {
            AndroidError::BrokenPipe
        } else {
            AndroidError::Temporary(format!("could not write stderr: {error}"))
        }
    })
}

fn drop_pending_config(
    config: &mut Vec<u8>,
    stats: &mut RunStats,
    events: &mut EventSink<impl Write>,
) -> Result<(), AndroidError> {
    if config.is_empty() {
        return Ok(());
    }
    let bytes = config.len() as u64;
    config.clear();
    stats.dropped += 1;
    event(events.dropped("config-without-frame", bytes))
}

fn spawn_drain<R: Read + Send + 'static>(
    reader: R,
    stream: &'static str,
    logs: Arc<Mutex<VecDeque<String>>>,
) -> JoinHandle<()> {
    thread::spawn(move || {
        let mut reader = BufReader::new(reader);
        let mut line = Vec::new();
        loop {
            line.clear();
            match reader.read_until(b'\n', &mut line) {
                Ok(0) => break,
                Ok(_) => {
                    let text = String::from_utf8_lossy(&line);
                    let text = text.trim();
                    if text.is_empty() {
                        continue;
                    }
                    let mut logs = logs.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
                    if logs.len() >= MAX_SERVER_LOG_LINES {
                        logs.pop_front();
                    }
                    logs.push_back(format!("{stream}: {text}"));
                }
                Err(error) if error.kind() == io::ErrorKind::Interrupted => {}
                Err(_) => break,
            }
        }
    })
}

fn free_loopback_port() -> Result<u16, AndroidError> {
    let listener = TcpListener::bind(("127.0.0.1", 0))?;
    let port = listener.local_addr()?.port();
    drop(listener);
    Ok(port)
}

fn random_scid() -> String {
    let mut bytes = [0u8; 4];
    let random = File::open("/dev/urandom").and_then(|mut file| file.read_exact(&mut bytes));
    let value = if random.is_ok() {
        u32::from_be_bytes(bytes)
    } else {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos() as u64;
        (nanos ^ (u64::from(std::process::id()) << 32)) as u32
    };
    let value = (value & 0x7fff_ffff).max(1);
    format!("{value:08x}")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::cli::Mode;
    use crate::cli::parse_args;

    #[test]
    fn config_derives_max_size_from_width_and_height() {
        let options = match parse_args([
            "--serial",
            "emulator-5554",
            "--server",
            "/tmp/scrcpy-server-v5.0.1",
            "--width",
            "540",
            "--height",
            "1200",
        ])
        .unwrap()
        {
            Mode::Run(options) => options,
            other => panic!("expected run mode, got {other:?}"),
        };
        let config = SessionConfig::from(&options);
        assert_eq!(config.max_size, 1200);
        assert_eq!(config.width, 540);
        assert_eq!(config.height, Some(1200));
    }

    #[test]
    fn random_scid_is_eight_lowercase_hex_digits() {
        for _ in 0..32 {
            let scid = random_scid();
            assert_eq!(scid.len(), 8, "{scid}");
            assert!(scid.bytes().all(|byte| byte.is_ascii_hexdigit()));
            assert!(scid.bytes().all(|byte| !byte.is_ascii_uppercase()));
            let value = u32::from_str_radix(&scid, 16).unwrap();
            assert!((1..=0x7fff_ffff).contains(&value), "{scid}");
        }
    }

    #[test]
    fn free_loopback_port_is_usable() {
        let port = free_loopback_port().unwrap();
        assert_ne!(port, 0);
        let listener = TcpListener::bind(("127.0.0.1", port));
        assert!(listener.is_ok(), "port {port} should be free");
    }

    #[test]
    fn error_exit_codes_match_the_contract() {
        assert_eq!(
            AndroidError::Usage("bad".into()).exit_code(),
            crate::EXIT_USAGE
        );
        assert_eq!(
            AndroidError::Protocol(ProtocolError::UnsupportedCodec(0x6832_3635)).exit_code(),
            crate::EXIT_UNSUPPORTED
        );
        assert_eq!(
            AndroidError::Protocol(ProtocolError::Configuration).exit_code(),
            crate::EXIT_INIT
        );
        assert_eq!(
            AndroidError::Temporary("later".into()).exit_code(),
            crate::EXIT_TEMPORARY
        );
        assert_eq!(AndroidError::BrokenPipe.exit_code(), crate::EXIT_OK);
    }
}
