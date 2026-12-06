//! scrcpy 5.0.1 video wire protocol.
//!
//! After the TCP forward connects, the device server writes:
//!
//! 1. a 4-byte big-endian codec id (`h264` is `0x68323634`);
//! 2. a 12-byte session header with the video width and height;
//! 3. a sequence of 12-byte packet headers, each followed by a payload.
//!
//! A session header has the MSB of byte 0 set. Byte 3, bit 0 is the
//! "client resized" flag; bytes 4..8 and 8..12 are width and height.
//!
//! A media header is `u64` PTS/flags followed by a `u32` payload size. Bits
//! 62 and 61 of the flags mark codec-config and key-frame packets; the low 61
//! bits are the presentation timestamp. There is no length-prefixed frame on
//! the wire beyond this 12-byte header.

use std::io::{self, Read};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Instant;

use thiserror::Error;

use crate::{MAX_CONFIG_BYTES, MAX_PACKET_BYTES, MAX_SKIP_BYTES, SCRCPY_H264_CODEC_ID};

pub const PACKET_HEADER_BYTES: usize = 12;
pub const SESSION_FLAG: u8 = 0x80;
pub const CONFIG_FLAG: u64 = 1 << 62;
pub const KEY_FLAG: u64 = 1 << 61;
pub const PTS_MASK: u64 = (1 << 61) - 1;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SessionHeader {
    pub width: u32,
    pub height: u32,
    pub client_resized: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct MediaHeader {
    pub config: bool,
    pub key: bool,
    pub pts: u64,
    pub size: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Header {
    Session(SessionHeader),
    Media(MediaHeader),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Packet {
    Session(SessionHeader),
    Media {
        config: bool,
        key: bool,
        pts: u64,
        payload: Vec<u8>,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct StreamMedia {
    pub config: bool,
    pub key: bool,
    pub pts: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum StreamEvent {
    Session(SessionHeader),
    Media(StreamMedia, Vec<u8>),
    Dropped { bytes: u64, reason: DropReason },
    Eof,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DropReason {
    PacketTooLarge,
    ConfigTooLarge,
}

impl DropReason {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::PacketTooLarge => "packet-too-large",
            Self::ConfigTooLarge => "config-too-large",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Handshake {
    pub width: u32,
    pub height: u32,
    pub client_resized: bool,
}

#[derive(Debug, Error, Clone, PartialEq, Eq)]
pub enum ProtocolError {
    #[error("scrcpy stream disabled by the device")]
    Disabled,
    #[error("scrcpy configuration error on the device")]
    Configuration,
    #[error("unsupported scrcpy codec 0x{0:08x}")]
    UnsupportedCodec(u32),
    #[error("scrcpy packet is too large: {0} bytes")]
    PacketTooLarge(u64),
    #[error("scrcpy packet length is zero")]
    EmptyPacket,
    #[error("scrcpy stream ended in the middle of a packet")]
    Truncated,
    #[error("unexpected scrcpy packet: the first packet must be a session header")]
    ExpectedSession,
    #[error("scrcpy handshake timed out")]
    Timeout,
    #[error("scrcpy stream stopped")]
    Stopped,
    #[error("scrcpy I/O error: {0}")]
    Io(String),
}

pub fn parse_codec_id(bytes: &[u8; 4]) -> u32 {
    u32::from_be_bytes(*bytes)
}

pub fn parse_header(header: &[u8; PACKET_HEADER_BYTES]) -> Header {
    if header[0] & SESSION_FLAG != 0 {
        Header::Session(SessionHeader {
            width: u32::from_be_bytes([header[4], header[5], header[6], header[7]]),
            height: u32::from_be_bytes([header[8], header[9], header[10], header[11]]),
            client_resized: header[3] & 1 != 0,
        })
    } else {
        let flags = u64::from_be_bytes([
            header[0], header[1], header[2], header[3], header[4], header[5], header[6], header[7],
        ]);
        Header::Media(MediaHeader {
            config: flags & CONFIG_FLAG != 0,
            key: flags & KEY_FLAG != 0,
            pts: flags & PTS_MASK,
            size: u32::from_be_bytes([header[8], header[9], header[10], header[11]]),
        })
    }
}

/// Read the codec id and require the first packet to be a session header.
pub fn read_handshake(
    reader: &mut impl Read,
    stop: &AtomicBool,
) -> Result<Handshake, ProtocolError> {
    read_handshake_until(reader, stop, None)
}

/// Read the handshake with an optional absolute deadline. The live sidecar
/// uses this so a forwarded socket that is accepted but never speaks cannot
/// hang startup forever.
pub fn read_handshake_until(
    reader: &mut impl Read,
    stop: &AtomicBool,
    deadline: Option<Instant>,
) -> Result<Handshake, ProtocolError> {
    let mut codec = [0u8; 4];
    read_exact_required(reader, &mut codec, stop, deadline)?;
    let codec = parse_codec_id(&codec);
    match codec {
        0 => return Err(ProtocolError::Disabled),
        1 => return Err(ProtocolError::Configuration),
        SCRCPY_H264_CODEC_ID => {}
        other => return Err(ProtocolError::UnsupportedCodec(other)),
    }

    let header = read_header(reader, stop, deadline)?.ok_or(ProtocolError::Truncated)?;
    match parse_header(&header) {
        Header::Session(session) => Ok(Handshake {
            width: session.width,
            height: session.height,
            client_resized: session.client_resized,
        }),
        Header::Media(_) => Err(ProtocolError::ExpectedSession),
    }
}

/// Allocation-bounded reader for the live TCP stream.
pub struct ScrcpyStream<R> {
    reader: R,
    stop: Arc<AtomicBool>,
}

impl<R: Read> ScrcpyStream<R> {
    pub fn new(reader: R, stop: Arc<AtomicBool>) -> Self {
        Self { reader, stop }
    }

    pub fn stop_handle(&self) -> Arc<AtomicBool> {
        Arc::clone(&self.stop)
    }

    pub fn next_event(&mut self) -> Result<StreamEvent, ProtocolError> {
        let Some(header) = read_header(&mut self.reader, &self.stop, None)? else {
            return Ok(StreamEvent::Eof);
        };

        match parse_header(&header) {
            Header::Session(session) => Ok(StreamEvent::Session(session)),
            Header::Media(media) => {
                if media.size == 0 {
                    return Err(ProtocolError::EmptyPacket);
                }
                let size = u64::from(media.size);
                if size > MAX_SKIP_BYTES {
                    return Err(ProtocolError::PacketTooLarge(size));
                }
                if size > MAX_PACKET_BYTES as u64 {
                    discard_exact(&mut self.reader, size, &self.stop)?;
                    return Ok(StreamEvent::Dropped {
                        bytes: size,
                        reason: DropReason::PacketTooLarge,
                    });
                }
                if media.config && size > MAX_CONFIG_BYTES as u64 {
                    discard_exact(&mut self.reader, size, &self.stop)?;
                    return Ok(StreamEvent::Dropped {
                        bytes: size,
                        reason: DropReason::ConfigTooLarge,
                    });
                }

                let mut payload = vec![0u8; media.size as usize];
                read_exact_required(&mut self.reader, &mut payload, &self.stop, None)?;
                Ok(StreamEvent::Media(
                    StreamMedia {
                        config: media.config,
                        key: media.key,
                        pts: media.pts,
                    },
                    payload,
                ))
            }
        }
    }
}

/// Push-based parser matching the TypeScript `ScrcpyPacketReader` contract.
///
/// This is useful for tests and for adapters that already own a read loop. The
/// sidecar's live path uses [`ScrcpyStream`] so an oversized packet can be
/// discarded without first buffering it.
#[derive(Debug, Default)]
pub struct ScrcpyPacketReader {
    tail: Vec<u8>,
}

impl ScrcpyPacketReader {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn push(&mut self, chunk: &[u8]) -> Result<Vec<Packet>, ProtocolError> {
        if chunk.is_empty() {
            return Ok(Vec::new());
        }

        let mut data = Vec::with_capacity(self.tail.len() + chunk.len());
        data.extend_from_slice(&self.tail);
        data.extend_from_slice(chunk);

        let mut packets = Vec::new();
        let mut offset = 0usize;
        while data.len() - offset >= PACKET_HEADER_BYTES {
            let mut header = [0u8; PACKET_HEADER_BYTES];
            header.copy_from_slice(&data[offset..offset + PACKET_HEADER_BYTES]);
            match parse_header(&header) {
                Header::Session(session) => {
                    packets.push(Packet::Session(session));
                    offset += PACKET_HEADER_BYTES;
                }
                Header::Media(media) => {
                    if media.size == 0 {
                        return Err(ProtocolError::EmptyPacket);
                    }
                    if media.size as usize > MAX_PACKET_BYTES {
                        return Err(ProtocolError::PacketTooLarge(u64::from(media.size)));
                    }
                    let start = offset + PACKET_HEADER_BYTES;
                    let end = start + media.size as usize;
                    if data.len() < end {
                        break;
                    }
                    packets.push(Packet::Media {
                        config: media.config,
                        key: media.key,
                        pts: media.pts,
                        payload: data[start..end].to_vec(),
                    });
                    offset = end;
                }
            }
        }

        self.tail = data[offset..].to_vec();
        if self.tail.len() > MAX_PACKET_BYTES + PACKET_HEADER_BYTES {
            return Err(ProtocolError::PacketTooLarge(self.tail.len() as u64));
        }
        Ok(packets)
    }
}

fn read_header(
    reader: &mut impl Read,
    stop: &AtomicBool,
    deadline: Option<Instant>,
) -> Result<Option<[u8; PACKET_HEADER_BYTES]>, ProtocolError> {
    let mut header = [0u8; PACKET_HEADER_BYTES];
    let mut filled = 0usize;
    while filled < PACKET_HEADER_BYTES {
        if stop.load(Ordering::SeqCst) {
            return Err(ProtocolError::Stopped);
        }
        if deadline.is_some_and(|deadline| Instant::now() >= deadline) {
            return Err(ProtocolError::Timeout);
        }
        match reader.read(&mut header[filled..]) {
            Ok(0) => {
                if filled == 0 {
                    return Ok(None);
                }
                return Err(ProtocolError::Truncated);
            }
            Ok(read) => filled += read,
            Err(error) if error.kind() == io::ErrorKind::Interrupted => {}
            Err(error)
                if error.kind() == io::ErrorKind::WouldBlock
                    || error.kind() == io::ErrorKind::TimedOut => {}
            Err(error) => return Err(ProtocolError::Io(error.to_string())),
        }
    }
    Ok(Some(header))
}

fn read_exact_required(
    reader: &mut impl Read,
    buffer: &mut [u8],
    stop: &AtomicBool,
    deadline: Option<Instant>,
) -> Result<(), ProtocolError> {
    let mut filled = 0usize;
    while filled < buffer.len() {
        if stop.load(Ordering::SeqCst) {
            return Err(ProtocolError::Stopped);
        }
        if deadline.is_some_and(|deadline| Instant::now() >= deadline) {
            return Err(ProtocolError::Timeout);
        }
        match reader.read(&mut buffer[filled..]) {
            Ok(0) => return Err(ProtocolError::Truncated),
            Ok(read) => filled += read,
            Err(error) if error.kind() == io::ErrorKind::Interrupted => {}
            Err(error)
                if error.kind() == io::ErrorKind::WouldBlock
                    || error.kind() == io::ErrorKind::TimedOut => {}
            Err(error) => return Err(ProtocolError::Io(error.to_string())),
        }
    }
    Ok(())
}

fn discard_exact(
    reader: &mut impl Read,
    mut remaining: u64,
    stop: &AtomicBool,
) -> Result<(), ProtocolError> {
    let mut scratch = [0u8; 64 * 1024];
    while remaining > 0 {
        let want = (remaining as usize).min(scratch.len());
        let read = {
            if stop.load(Ordering::SeqCst) {
                return Err(ProtocolError::Stopped);
            }
            match reader.read(&mut scratch[..want]) {
                Ok(0) => return Err(ProtocolError::Truncated),
                Ok(read) => read,
                Err(error) if error.kind() == io::ErrorKind::Interrupted => continue,
                Err(error)
                    if error.kind() == io::ErrorKind::WouldBlock
                        || error.kind() == io::ErrorKind::TimedOut =>
                {
                    continue;
                }
                Err(error) => return Err(ProtocolError::Io(error.to_string())),
            }
        };
        remaining -= read as u64;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use std::io::Cursor;

    use super::*;

    fn session_header(width: u32, height: u32, client_resized: bool) -> [u8; 12] {
        let mut header = [0u8; 12];
        header[0] = 0x80;
        if client_resized {
            header[3] = 1;
        }
        header[4..8].copy_from_slice(&width.to_be_bytes());
        header[8..12].copy_from_slice(&height.to_be_bytes());
        header
    }

    fn media_header(config: bool, key: bool, pts: u64, size: u32) -> [u8; 12] {
        let mut flags = pts & PTS_MASK;
        if config {
            flags |= CONFIG_FLAG;
        }
        if key {
            flags |= KEY_FLAG;
        }
        let mut header = [0u8; 12];
        header[..8].copy_from_slice(&flags.to_be_bytes());
        header[8..].copy_from_slice(&size.to_be_bytes());
        header
    }

    fn media_packet(config: bool, key: bool, pts: u64, payload: &[u8]) -> Vec<u8> {
        let mut packet = media_header(config, key, pts, payload.len() as u32).to_vec();
        packet.extend_from_slice(payload);
        packet
    }

    fn stream_bytes() -> Vec<u8> {
        let mut bytes = session_header(540, 1200, false).to_vec();
        bytes.extend_from_slice(&media_packet(true, false, 0, &[0, 0, 0, 1, 0x67, 0x42]));
        bytes.extend_from_slice(&media_packet(false, true, 1_000, &[0, 0, 0, 1, 0x65, 0x88]));
        bytes.extend_from_slice(&session_header(1200, 540, false));
        bytes.extend_from_slice(&media_packet(
            false,
            false,
            2_000,
            &[0, 0, 0, 1, 0x41, 0x9a],
        ));
        bytes
    }

    #[test]
    fn parses_codec_id() {
        assert_eq!(parse_codec_id(b"h264"), SCRCPY_H264_CODEC_ID);
        assert_eq!(parse_codec_id(b"h265"), 0x6832_3635);
    }

    #[test]
    fn parses_session_headers() {
        let header = session_header(1080, 2400, true);
        assert_eq!(
            parse_header(&header),
            Header::Session(SessionHeader {
                width: 1080,
                height: 2400,
                client_resized: true,
            })
        );
    }

    #[test]
    fn parses_media_flags_and_pts() {
        let header = media_header(true, true, 1234, 99);
        assert_eq!(
            parse_header(&header),
            Header::Media(MediaHeader {
                config: true,
                key: true,
                pts: 1234,
                size: 99,
            })
        );

        let header = media_header(false, false, (1 << 60) + 7, 1);
        let Header::Media(media) = parse_header(&header) else {
            panic!("expected media");
        };
        assert!(!media.config);
        assert!(!media.key);
        assert_eq!(media.pts, (1 << 60) + 7);
    }

    #[test]
    fn push_reader_handles_every_split_point() {
        let bytes = stream_bytes();
        for split in 0..bytes.len() {
            let mut reader = ScrcpyPacketReader::new();
            let mut packets = reader.push(&bytes[..split]).unwrap();
            packets.extend(reader.push(&bytes[split..]).unwrap());
            assert_eq!(packets.len(), 5, "split at {split}");
            assert!(matches!(packets[0], Packet::Session(_)));
            assert!(matches!(packets[2], Packet::Media { key: true, .. }));
            assert!(matches!(packets[4], Packet::Media { key: false, .. }));
        }
    }

    #[test]
    fn push_reader_handles_byte_at_a_time() {
        let bytes = stream_bytes();
        let mut reader = ScrcpyPacketReader::new();
        let mut packets = Vec::new();
        for byte in bytes {
            packets.extend(reader.push(&[byte]).unwrap());
        }
        assert_eq!(packets.len(), 5);
        let Packet::Media { payload, .. } = &packets[1] else {
            panic!("expected media");
        };
        assert_eq!(payload, &[0, 0, 0, 1, 0x67, 0x42]);
    }

    #[test]
    fn push_reader_handles_multiple_packets_in_one_chunk() {
        let bytes = stream_bytes();
        let mut reader = ScrcpyPacketReader::new();
        let packets = reader.push(&bytes).unwrap();
        assert_eq!(packets.len(), 5);
        assert!(reader.push(&[]).unwrap().is_empty());
    }

    #[test]
    fn push_reader_rejects_oversized_packets() {
        let mut bytes = media_header(false, false, 0, (MAX_PACKET_BYTES + 1) as u32).to_vec();
        bytes.extend_from_slice(&[0u8; 16]);
        let error = ScrcpyPacketReader::new().push(&bytes).unwrap_err();
        assert_eq!(
            error,
            ProtocolError::PacketTooLarge((MAX_PACKET_BYTES + 1) as u64)
        );
    }

    #[test]
    fn push_reader_rejects_zero_length_packets() {
        let bytes = media_header(false, false, 0, 0).to_vec();
        let error = ScrcpyPacketReader::new().push(&bytes).unwrap_err();
        assert_eq!(error, ProtocolError::EmptyPacket);
    }

    #[test]
    fn handshake_deadline_prevents_silent_hangs() {
        struct Silent;
        impl Read for Silent {
            fn read(&mut self, _buffer: &mut [u8]) -> io::Result<usize> {
                Err(io::Error::new(io::ErrorKind::WouldBlock, "silent"))
            }
        }

        let stop = AtomicBool::new(false);
        assert_eq!(
            read_handshake_until(&mut Silent, &stop, Some(Instant::now())).unwrap_err(),
            ProtocolError::Timeout
        );
    }

    #[test]
    fn handshake_requires_h264_and_a_session_header() {
        let mut bytes = SCRCPY_H264_CODEC_ID.to_be_bytes().to_vec();
        bytes.extend_from_slice(&session_header(540, 1200, false));
        let stop = AtomicBool::new(false);
        let handshake = read_handshake(&mut Cursor::new(bytes), &stop).unwrap();
        assert_eq!(handshake.width, 540);
        assert_eq!(handshake.height, 1200);

        let mut bytes = 0x6832_3635u32.to_be_bytes().to_vec();
        bytes.extend_from_slice(&session_header(540, 1200, false));
        assert_eq!(
            read_handshake(&mut Cursor::new(bytes), &stop).unwrap_err(),
            ProtocolError::UnsupportedCodec(0x6832_3635)
        );

        let mut bytes = SCRCPY_H264_CODEC_ID.to_be_bytes().to_vec();
        bytes.extend_from_slice(&media_header(false, true, 0, 1));
        bytes.push(0);
        assert_eq!(
            read_handshake(&mut Cursor::new(bytes), &stop).unwrap_err(),
            ProtocolError::ExpectedSession
        );
    }

    #[test]
    fn stream_reads_packets_and_reports_eof() {
        let bytes = stream_bytes();
        let stop = Arc::new(AtomicBool::new(false));
        let mut stream = ScrcpyStream::new(Cursor::new(bytes), stop);
        assert!(matches!(
            stream.next_event().unwrap(),
            StreamEvent::Session(SessionHeader { width: 540, .. })
        ));
        assert!(matches!(
            stream.next_event().unwrap(),
            StreamEvent::Media(StreamMedia { config: true, .. }, _)
        ));
        assert!(matches!(
            stream.next_event().unwrap(),
            StreamEvent::Media(StreamMedia { key: true, .. }, _)
        ));
        assert!(matches!(
            stream.next_event().unwrap(),
            StreamEvent::Session(SessionHeader { width: 1200, .. })
        ));
        assert!(matches!(
            stream.next_event().unwrap(),
            StreamEvent::Media(StreamMedia { key: false, .. }, _)
        ));
        assert_eq!(stream.next_event().unwrap(), StreamEvent::Eof);
    }

    #[test]
    fn stream_drops_oversized_config_without_allocating_it() {
        let mut bytes = media_header(true, false, 0, (MAX_CONFIG_BYTES + 1) as u32).to_vec();
        bytes.resize(bytes.len() + MAX_CONFIG_BYTES + 1, 0);
        let stop = Arc::new(AtomicBool::new(false));
        let mut stream = ScrcpyStream::new(Cursor::new(bytes), stop);
        assert_eq!(
            stream.next_event().unwrap(),
            StreamEvent::Dropped {
                bytes: (MAX_CONFIG_BYTES + 1) as u64,
                reason: DropReason::ConfigTooLarge,
            }
        );
    }

    #[test]
    fn stream_drops_oversized_media_and_continues() {
        let header = media_header(false, false, 0, (MAX_PACKET_BYTES + 1) as u32);
        let tail = media_packet(false, false, 77, &[0, 0, 0, 1, 0x41, 0x9a]);
        let reader = Cursor::new(header.to_vec())
            .chain(std::io::repeat(0).take((MAX_PACKET_BYTES + 1) as u64))
            .chain(Cursor::new(tail));
        let stop = Arc::new(AtomicBool::new(false));
        let mut stream = ScrcpyStream::new(reader, stop);
        assert_eq!(
            stream.next_event().unwrap(),
            StreamEvent::Dropped {
                bytes: (MAX_PACKET_BYTES + 1) as u64,
                reason: DropReason::PacketTooLarge,
            }
        );
        let StreamEvent::Media(media, payload) = stream.next_event().unwrap() else {
            panic!("expected the next media packet");
        };
        assert_eq!(media.pts, 77);
        assert_eq!(payload, [0, 0, 0, 1, 0x41, 0x9a]);
    }

    #[test]
    fn stream_reports_truncated_payload() {
        let mut bytes = media_header(false, true, 0, 10).to_vec();
        bytes.extend_from_slice(&[1, 2, 3]);
        let stop = Arc::new(AtomicBool::new(false));
        let mut stream = ScrcpyStream::new(Cursor::new(bytes), stop);
        assert_eq!(stream.next_event().unwrap_err(), ProtocolError::Truncated);
    }

    #[test]
    fn stream_honors_the_stop_flag() {
        let stop = Arc::new(AtomicBool::new(true));
        let mut stream = ScrcpyStream::new(Cursor::new(Vec::new()), stop);
        assert_eq!(stream.next_event().unwrap_err(), ProtocolError::Stopped);
    }
}
