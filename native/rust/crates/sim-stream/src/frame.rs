//! The binary stdout contract shared with `src/annexb.ts`.
//!
//! Every emitted NAL is `[u32 big-endian payload length][payload]`, where the
//! payload is one Annex-B NAL including its `00 00 00 01` start code. The
//! TypeScript `FramedReader` accepts up to 32 MiB per chunk and rejects zero
//! length, so this module enforces the same bounds before writing.

use std::io::{self, Write};

/// `FramedReader`'s maximum chunk size.
pub const MAX_FRAME_BYTES: usize = 32 * 1024 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum FrameError {
    #[error("a frame payload must not be empty")]
    Empty,
    #[error("a frame payload exceeds the {MAX_FRAME_BYTES}-byte limit")]
    TooLarge,
    #[cfg(test)]
    #[error("the stream ended in the middle of a frame")]
    Truncated,
}

/// Write one length-prefixed frame and flush it.
pub fn write_frame(out: &mut impl Write, payload: &[u8]) -> io::Result<()> {
    if payload.is_empty() {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            FrameError::Empty,
        ));
    }
    let length = u32::try_from(payload.len())
        .map_err(|_| io::Error::new(io::ErrorKind::InvalidInput, FrameError::TooLarge))?;
    if payload.len() > MAX_FRAME_BYTES {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            FrameError::TooLarge,
        ));
    }
    out.write_all(&length.to_be_bytes())?;
    out.write_all(payload)?;
    out.flush()
}

/// Parse a complete length-prefixed stream. Used by tests and by the live
/// verification harness; the production path only writes.
#[cfg(test)]
pub fn parse_frames(data: &[u8]) -> Result<Vec<&[u8]>, FrameError> {
    let mut frames = Vec::new();
    let mut offset = 0usize;
    while offset < data.len() {
        if data.len() - offset < 4 {
            return Err(FrameError::Truncated);
        }
        let length = u32::from_be_bytes([
            data[offset],
            data[offset + 1],
            data[offset + 2],
            data[offset + 3],
        ]) as usize;
        offset += 4;
        if length == 0 {
            return Err(FrameError::Empty);
        }
        if length > MAX_FRAME_BYTES {
            return Err(FrameError::TooLarge);
        }
        if data.len() - offset < length {
            return Err(FrameError::Truncated);
        }
        frames.push(&data[offset..offset + length]);
        offset += length;
    }
    Ok(frames)
}

/// The H.264 NAL unit type at the start of an Annex-B payload.
#[cfg(test)]
pub fn nal_type(payload: &[u8]) -> Option<u8> {
    let header = if payload.starts_with(&[0, 0, 0, 1]) {
        4
    } else if payload.starts_with(&[0, 0, 1]) {
        3
    } else {
        return None;
    };
    payload.get(header).map(|byte| byte & 0x1f)
}

#[cfg(test)]
mod tests {
    use super::*;

    const SPS: &[u8] = &[0, 0, 0, 1, 0x67, 0x42, 0x00, 0x1e];
    const PPS: &[u8] = &[0, 0, 0, 1, 0x68, 0xce];
    const IDR: &[u8] = &[0, 0, 0, 1, 0x65, 0x88, 0x84];

    #[test]
    fn writes_a_big_endian_length_prefix() {
        let mut output = Vec::new();
        write_frame(&mut output, SPS).unwrap();
        assert_eq!(&output[..4], &[0, 0, 0, 8]);
        assert_eq!(&output[4..], SPS);
    }

    #[test]
    fn parses_multiple_frames_without_reordering() {
        let mut output = Vec::new();
        write_frame(&mut output, SPS).unwrap();
        write_frame(&mut output, PPS).unwrap();
        write_frame(&mut output, IDR).unwrap();
        let frames = parse_frames(&output).unwrap();
        assert_eq!(frames, vec![SPS, PPS, IDR]);
    }

    #[test]
    fn rejects_zero_length_and_oversized_frames() {
        let mut output = Vec::new();
        assert_eq!(
            write_frame(&mut output, &[]).unwrap_err().kind(),
            io::ErrorKind::InvalidInput
        );
        assert_eq!(parse_frames(&[0, 0, 0, 0]).unwrap_err(), FrameError::Empty);
        assert_eq!(
            parse_frames(&[0, 0, 0, 4, 1, 2]).unwrap_err(),
            FrameError::Truncated
        );
        assert_eq!(
            parse_frames(&[0, 0, 0, 1]).unwrap_err(),
            FrameError::Truncated
        );
    }

    #[test]
    fn reports_the_nal_type_at_the_start_code() {
        assert_eq!(nal_type(SPS), Some(7));
        assert_eq!(nal_type(PPS), Some(8));
        assert_eq!(nal_type(IDR), Some(5));
        assert_eq!(nal_type(&[0, 0, 1, 0x41]), Some(1));
        assert_eq!(nal_type(&[0x65, 0x88]), None);
        assert_eq!(nal_type(&[0, 0, 0, 1]), None);
    }
}
