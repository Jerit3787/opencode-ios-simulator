//! Rust-native `ios-sim-stream`: direct CoreSimulator framebuffer capture and
//! VideoToolbox H.264, with the legacy length-prefixed Annex-B stdout format.
//!
//! The binary is a drop-in for the Swift helper used by `src/stream.ts`. fMP4
//! stays on the Swift/ffmpeg path for now; `--format fmp4` returns the
//! workspace's `unsupported` exit code (4) instead of silently changing the
//! wire format.

mod cli;
mod entry;
mod error;
mod frame;
mod geometry;
mod signal;

pub use entry::run;
