//! H.264 Annex-B access-unit framing.
//!
//! scrcpy's media payloads are already Annex-B byte streams produced by
//! MediaCodec. Config packets (SPS/PPS) arrive separately and scrcpy's own
//! demuxer prepends them to the next media packet; this module does the same
//! before framing the access unit for the pane.

use std::io::{self, Write};

/// Number of bytes in the Annex-B start code at the beginning of `data`.
pub fn start_code_len(data: &[u8]) -> usize {
    if data.len() >= 4 && data[..4] == [0, 0, 0, 1] {
        4
    } else if data.len() >= 3 && data[..3] == [0, 0, 1] {
        3
    } else {
        0
    }
}

pub fn has_start_code(data: &[u8]) -> bool {
    start_code_len(data) > 0
}

/// Length of `data` after ensuring it begins with an Annex-B start code.
pub fn annex_b_len(data: &[u8]) -> usize {
    if data.is_empty() {
        0
    } else if has_start_code(data) {
        data.len()
    } else {
        data.len() + 4
    }
}

/// Write `data`, adding a 4-byte start code when it lacks one.
pub fn write_annex_b(out: &mut impl Write, data: &[u8]) -> io::Result<usize> {
    if data.is_empty() {
        return Ok(0);
    }
    if !has_start_code(data) {
        out.write_all(&[0, 0, 0, 1])?;
    }
    out.write_all(data)?;
    Ok(annex_b_len(data))
}

/// Emit one access unit, optionally prefixed with a codec-config payload.
///
/// The length prefix counts the bytes that follow it, including any start code
/// inserted for a payload that lacked one. With `raw`, no length prefix is
/// written (the pane's `--raw` debugging mode).
pub fn write_access_unit(
    out: &mut impl Write,
    config: &[u8],
    media: &[u8],
    raw: bool,
) -> io::Result<u64> {
    if media.is_empty() {
        return Ok(0);
    }
    let total = annex_b_len(config) + annex_b_len(media);
    if !raw {
        let length = u32::try_from(total)
            .map_err(|_| io::Error::new(io::ErrorKind::InvalidInput, "access unit too large"))?;
        out.write_all(&length.to_be_bytes())?;
    }
    write_annex_b(out, config)?;
    write_annex_b(out, media)?;
    Ok(total as u64)
}

#[cfg(test)]
mod tests {
    use super::*;

    const SPS_PPS: &[u8] = &[0, 0, 0, 1, 0x67, 0x42, 0x00, 0x1e, 0, 0, 0, 1, 0x68, 0xce];
    const IDR: &[u8] = &[0, 0, 0, 1, 0x65, 0x88, 0x84];
    const DELTA: &[u8] = &[0, 0, 0, 1, 0x41, 0x9a];

    #[test]
    fn detects_both_start_code_lengths() {
        assert_eq!(start_code_len(&[0, 0, 0, 1, 0x65]), 4);
        assert_eq!(start_code_len(&[0, 0, 1, 0x65]), 3);
        assert_eq!(start_code_len(&[0x65, 0x88]), 0);
        assert_eq!(start_code_len(&[]), 0);
    }

    #[test]
    fn prepends_start_code_only_when_missing() {
        let mut out = Vec::new();
        let written = write_annex_b(&mut out, &[0x65, 0x88]).unwrap();
        assert_eq!(written, 6);
        assert_eq!(out, [0, 0, 0, 1, 0x65, 0x88]);

        let mut out = Vec::new();
        write_annex_b(&mut out, IDR).unwrap();
        assert_eq!(out, IDR);
    }

    #[test]
    fn frames_config_and_media_as_one_access_unit() {
        let mut out = Vec::new();
        let written = write_access_unit(&mut out, SPS_PPS, IDR, false).unwrap();
        let expected_len = (SPS_PPS.len() + IDR.len()) as u32;
        assert_eq!(&out[..4], &expected_len.to_be_bytes());
        assert_eq!(&out[4..], [SPS_PPS, IDR].concat());
        assert_eq!(written, u64::from(expected_len));
    }

    #[test]
    fn raw_mode_has_no_length_prefix() {
        let mut out = Vec::new();
        write_access_unit(&mut out, SPS_PPS, IDR, true).unwrap();
        assert_eq!(out, [SPS_PPS, IDR].concat());
    }

    #[test]
    fn media_without_config_is_framed_alone() {
        let mut out = Vec::new();
        write_access_unit(&mut out, &[], DELTA, false).unwrap();
        let expected_len = DELTA.len() as u32;
        assert_eq!(&out[..4], &expected_len.to_be_bytes());
        assert_eq!(&out[4..], DELTA);
    }

    #[test]
    fn empty_media_emits_nothing() {
        let mut out = Vec::new();
        assert_eq!(write_access_unit(&mut out, SPS_PPS, &[], false).unwrap(), 0);
        assert!(out.is_empty());
    }
}
