use std::io::{BufRead, BufReader, Read};

use crate::error::ProtocolError;

/// Reads newline-delimited JSON, trimming `\r\n` and enforcing a line cap.
pub struct LineReader<R: Read> {
    reader: BufReader<R>,
    max_line_bytes: usize,
}

impl<R: Read> LineReader<R> {
    pub fn new(reader: R) -> Self {
        Self::with_max_line_bytes(reader, crate::DEFAULT_MAX_LINE_BYTES)
    }

    pub fn with_max_line_bytes(reader: R, max_line_bytes: usize) -> Self {
        Self {
            reader: BufReader::new(reader),
            max_line_bytes,
        }
    }

    /// Returns `None` at EOF. Empty lines are returned as empty strings so the
    /// caller can decide whether to ignore them.
    pub fn read_line(&mut self) -> Result<Option<String>, ProtocolError> {
        let mut buffer = Vec::new();
        let read = self.reader.read_until(b'\n', &mut buffer)?;
        if read == 0 {
            return Ok(None);
        }
        if buffer.len() > self.max_line_bytes {
            return Err(ProtocolError::TooLarge(self.max_line_bytes));
        }
        while matches!(buffer.last(), Some(b'\n' | b'\r')) {
            buffer.pop();
        }
        let line = String::from_utf8(buffer)
            .map_err(|error| ProtocolError::InvalidJson(error.to_string()))?;
        Ok(Some(line))
    }
}

#[cfg(test)]
mod tests {
    use std::io::Cursor;

    use super::*;

    /// Yields one byte per read so split reads are exercised.
    struct OneByte<R>(R);

    impl<R: Read> Read for OneByte<R> {
        fn read(&mut self, buffer: &mut [u8]) -> std::io::Result<usize> {
            if buffer.is_empty() {
                return Ok(0);
            }
            let mut byte = [0_u8; 1];
            let read = self.0.read(&mut byte)?;
            if read == 1 {
                buffer[0] = byte[0];
            }
            Ok(read)
        }
    }

    #[test]
    fn reads_multiple_lines() {
        let mut reader = LineReader::new(Cursor::new(b"one\ntwo\n"));
        assert_eq!(reader.read_line().unwrap().as_deref(), Some("one"));
        assert_eq!(reader.read_line().unwrap().as_deref(), Some("two"));
        assert_eq!(reader.read_line().unwrap(), None);
    }

    #[test]
    fn handles_split_reads_and_crlf() {
        let mut reader = LineReader::new(OneByte(Cursor::new(b"one\r\ntwo\r\n")));
        assert_eq!(reader.read_line().unwrap().as_deref(), Some("one"));
        assert_eq!(reader.read_line().unwrap().as_deref(), Some("two"));
        assert_eq!(reader.read_line().unwrap(), None);
    }

    #[test]
    fn returns_the_last_line_without_a_newline() {
        let mut reader = LineReader::new(Cursor::new(b"one\ntwo"));
        assert_eq!(reader.read_line().unwrap().as_deref(), Some("one"));
        assert_eq!(reader.read_line().unwrap().as_deref(), Some("two"));
        assert_eq!(reader.read_line().unwrap(), None);
    }

    #[test]
    fn rejects_oversized_lines() {
        let mut reader = LineReader::with_max_line_bytes(Cursor::new(b"abcd\n"), 4);
        assert_eq!(reader.read_line().unwrap_err(), ProtocolError::TooLarge(4));
    }

    #[test]
    fn rejects_invalid_utf8() {
        let mut reader = LineReader::new(Cursor::new([0xff, b'\n']));
        assert!(matches!(
            reader.read_line().unwrap_err(),
            ProtocolError::InvalidJson(_)
        ));
    }
}
