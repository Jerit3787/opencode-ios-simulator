//! Android scrcpy session sidecar.
//!
//! The library owns the host side of a scrcpy video session: it verifies and
//! pushes the pinned server JAR, sets up the adb forward, starts
//! `app_process`, reads the scrcpy handshake and packet stream, and emits
//! length-prefixed H.264 Annex-B access units. Device lifecycle commands and
//! adb itself are still external processes, exactly as the design recommends.
//!
//! The binary (`sim-android-scrcpy`) is a thin wrapper around [`session`].

mod entry;

pub use entry::run;

pub mod adb;
pub mod cli;
pub mod events;
pub mod h264;
pub mod protocol;
pub mod session;
pub mod sha256;
pub mod signal;

use std::time::Duration;

/// Pinned scrcpy device-server version. The server checks this exact string.
pub const SCRCPY_VERSION: &str = "5.0.1";

/// Default remote location used by the scrcpy server's classpath.
pub const REMOTE_SERVER: &str = "/data/local/tmp/scrcpy-server.jar";

/// Fourcc for H.264: the 4 codec bytes are `h264`.
pub const SCRCPY_H264_CODEC_ID: u32 = 0x6832_3634;

/// SHA-256 of `vendor/scrcpy/scrcpy-server-v5.0.1`, pinned by the design docs.
pub const PINNED_SERVER_SHA256: &str =
    "764eb6f79811d5211fe9df341120882ba9994c7a61b897d7bf3fb662e53bc536";

/// Packet payloads larger than this are discarded (not buffered) and reported.
pub const MAX_PACKET_BYTES: usize = 32 * 1024 * 1024;

/// Codec-config packets larger than this are discarded and reported.
pub const MAX_CONFIG_BYTES: usize = 1024 * 1024;

/// A header declaring a payload larger than this aborts the session rather
/// than draining an unbounded amount of data from the socket.
pub const MAX_SKIP_BYTES: u64 = 1024 * 1024 * 1024;

/// Time allowed for the forwarded socket to accept a connection.
pub const CONNECT_TIMEOUT: Duration = Duration::from_secs(8);

/// Socket read timeout. A timeout only means "no frame yet"; the read loop
/// checks the stop flag and continues.
pub const READ_TIMEOUT: Duration = Duration::from_millis(200);

/// Time allowed for each cleanup adb command.
pub const CLEANUP_TIMEOUT: Duration = Duration::from_secs(5);

/// Time allowed for `adb push`.
pub const PUSH_TIMEOUT: Duration = Duration::from_secs(60);

/// Time allowed for `adb forward` and `forward --remove`.
pub const FORWARD_TIMEOUT: Duration = Duration::from_secs(15);

pub const EXIT_OK: u8 = 0;
pub const EXIT_USAGE: u8 = 2;
pub const EXIT_PROTOCOL: u8 = 3;
pub const EXIT_UNSUPPORTED: u8 = 4;
pub const EXIT_INIT: u8 = 5;
pub const EXIT_TEMPORARY: u8 = 75;

/// Feature advertised by `--protocol-version` and the stderr hello.
pub const FEATURE_SCRCPY: &str = "android.scrcpy";

/// Metadata shared by `--protocol-version` and the stderr hello line.
pub fn protocol_hello() -> sim_protocol::hello::Hello {
    sim_protocol::hello::Hello::new(
        env!("CARGO_PKG_VERSION"),
        option_env!("OPENCODE_SIM_COMMIT").unwrap_or("unknown"),
    )
    .with_features(vec![FEATURE_SCRCPY.to_owned()])
    .with_scrcpy(vec![SCRCPY_VERSION.to_owned()])
}

/// `hello` event for binary-stdout helpers: a single NDJSON line on stderr.
pub fn hello_event() -> serde_json::Value {
    let mut value = protocol_hello().to_value();
    if let Some(object) = value.as_object_mut() {
        object.insert("event".to_owned(), serde_json::json!("hello"));
    }
    value
}
