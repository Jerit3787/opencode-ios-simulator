//! NDJSON events written to stderr by the sidecar.
//!
//! Stdout is reserved for binary H.264. Every diagnostic is one JSON object per
//! line on stderr, which keeps `--raw > file.h264` usable.

use std::io::{self, Write};

use serde_json::{Value, json};

pub struct EventSink<W: Write> {
    out: W,
}

impl<W: Write> EventSink<W> {
    pub fn new(out: W) -> Self {
        Self { out }
    }

    pub fn emit(&mut self, event: Value) -> io::Result<()> {
        let line = serde_json::to_vec(&event)
            .map_err(|error| io::Error::new(io::ErrorKind::InvalidData, error))?;
        self.out.write_all(&line)?;
        self.out.write_all(b"\n")?;
        self.out.flush()
    }

    pub fn hello(&mut self) -> io::Result<()> {
        self.emit(crate::hello_event())
    }

    pub fn ready(&mut self, width: u32, height: u32, raw: bool) -> io::Result<()> {
        self.emit(json!({
            "event": "ready",
            "codec": "h264",
            "width": width,
            "height": height,
            "raw": raw,
        }))
    }

    pub fn video_size(&mut self, width: u32, height: u32, client_resized: bool) -> io::Result<()> {
        self.emit(json!({
            "event": "video-size",
            "width": width,
            "height": height,
            "clientResize": client_resized,
        }))
    }

    pub fn config(&mut self, bytes: usize) -> io::Result<()> {
        self.emit(json!({
            "event": "config",
            "bytes": bytes,
        }))
    }

    pub fn first_frame(&mut self, key: bool, bytes: u64) -> io::Result<()> {
        self.emit(json!({
            "event": "first-frame",
            "key": key,
            "bytes": bytes,
        }))
    }

    pub fn dropped(&mut self, reason: &str, bytes: u64) -> io::Result<()> {
        self.emit(json!({
            "event": "dropped",
            "reason": reason,
            "bytes": bytes,
        }))
    }

    pub fn warning(&mut self, message: &str) -> io::Result<()> {
        self.emit(json!({
            "event": "warning",
            "message": message,
        }))
    }

    pub fn error(&mut self, code: &str, message: &str) -> io::Result<()> {
        self.emit(json!({
            "event": "error",
            "code": code,
            "message": message,
        }))
    }

    pub fn stopped(
        &mut self,
        reason: &str,
        frames: u64,
        dropped: u64,
        bytes: u64,
    ) -> io::Result<()> {
        self.emit(json!({
            "event": "stopped",
            "reason": reason,
            "frames": frames,
            "dropped": dropped,
            "bytes": bytes,
        }))
    }

    pub fn into_inner(self) -> W {
        self.out
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_event_is_a_single_json_line() {
        let mut sink = EventSink::new(Vec::new());
        sink.ready(540, 1200, false).unwrap();
        sink.video_size(1200, 540, true).unwrap();
        sink.error("socket_closed", "line one\nline two").unwrap();
        let output = String::from_utf8(sink.into_inner()).unwrap();
        let lines: Vec<&str> = output.lines().collect();
        assert_eq!(lines.len(), 3);
        for line in lines {
            let _: Value = serde_json::from_str(line).unwrap();
        }
        assert!(output.contains("\"event\":\"video-size\""));
        assert!(output.contains("\"clientResize\":true"));
    }
}
