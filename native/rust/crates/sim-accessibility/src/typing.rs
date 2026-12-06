//! US-ASCII text to HID keyboard usage codes. Non-ASCII input is rejected so
//! the caller can fall back to AXe's layout-aware typing.

use crate::error::AxError;

pub const LEFT_SHIFT: u32 = 225;
pub const ENTER: u32 = 40;
pub const BACKSPACE: u32 = 42;
pub const TAB: u32 = 43;
pub const SPACE: u32 = 44;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct KeyEvent {
    pub usage: u32,
    pub shift: bool,
}

pub fn text_to_events(text: &str) -> Result<Vec<KeyEvent>, AxError> {
    let mut events = Vec::new();
    for character in text.chars() {
        if !character.is_ascii() {
            return Err(AxError::unsupported_text(format!(
                "The first accessibility slice types US-ASCII only; {character:?} needs AXe's keyboard layout handling."
            )));
        }
        match character {
            '\r' => continue,
            '\n' => events.push(KeyEvent {
                usage: ENTER,
                shift: false,
            }),
            '\t' => events.push(KeyEvent {
                usage: TAB,
                shift: false,
            }),
            '\u{8}' => events.push(KeyEvent {
                usage: BACKSPACE,
                shift: false,
            }),
            'a'..='z' => events.push(KeyEvent {
                usage: 4 + u32::from(character as u8 - b'a'),
                shift: false,
            }),
            'A'..='Z' => events.push(KeyEvent {
                usage: 4 + u32::from(character as u8 - b'A'),
                shift: true,
            }),
            '1'..='9' => events.push(KeyEvent {
                usage: 30 + u32::from(character as u8 - b'1'),
                shift: false,
            }),
            '0' => events.push(KeyEvent {
                usage: 39,
                shift: false,
            }),
            ' ' => events.push(KeyEvent {
                usage: SPACE,
                shift: false,
            }),
            '-' => events.push(KeyEvent {
                usage: 45,
                shift: false,
            }),
            '_' => events.push(KeyEvent {
                usage: 45,
                shift: true,
            }),
            '=' => events.push(KeyEvent {
                usage: 46,
                shift: false,
            }),
            '+' => events.push(KeyEvent {
                usage: 46,
                shift: true,
            }),
            '[' => events.push(KeyEvent {
                usage: 47,
                shift: false,
            }),
            '{' => events.push(KeyEvent {
                usage: 47,
                shift: true,
            }),
            ']' => events.push(KeyEvent {
                usage: 48,
                shift: false,
            }),
            '}' => events.push(KeyEvent {
                usage: 48,
                shift: true,
            }),
            '\\' => events.push(KeyEvent {
                usage: 49,
                shift: false,
            }),
            '|' => events.push(KeyEvent {
                usage: 49,
                shift: true,
            }),
            ';' => events.push(KeyEvent {
                usage: 51,
                shift: false,
            }),
            ':' => events.push(KeyEvent {
                usage: 51,
                shift: true,
            }),
            '\'' => events.push(KeyEvent {
                usage: 52,
                shift: false,
            }),
            '"' => events.push(KeyEvent {
                usage: 52,
                shift: true,
            }),
            '`' => events.push(KeyEvent {
                usage: 53,
                shift: false,
            }),
            '~' => events.push(KeyEvent {
                usage: 53,
                shift: true,
            }),
            ',' => events.push(KeyEvent {
                usage: 54,
                shift: false,
            }),
            '<' => events.push(KeyEvent {
                usage: 54,
                shift: true,
            }),
            '.' => events.push(KeyEvent {
                usage: 55,
                shift: false,
            }),
            '>' => events.push(KeyEvent {
                usage: 55,
                shift: true,
            }),
            '/' => events.push(KeyEvent {
                usage: 56,
                shift: false,
            }),
            '?' => events.push(KeyEvent {
                usage: 56,
                shift: true,
            }),
            '!' => events.push(KeyEvent {
                usage: 30,
                shift: true,
            }),
            '@' => events.push(KeyEvent {
                usage: 31,
                shift: true,
            }),
            '#' => events.push(KeyEvent {
                usage: 32,
                shift: true,
            }),
            '$' => events.push(KeyEvent {
                usage: 33,
                shift: true,
            }),
            '%' => events.push(KeyEvent {
                usage: 34,
                shift: true,
            }),
            '^' => events.push(KeyEvent {
                usage: 35,
                shift: true,
            }),
            '&' => events.push(KeyEvent {
                usage: 36,
                shift: true,
            }),
            '*' => events.push(KeyEvent {
                usage: 37,
                shift: true,
            }),
            '(' => events.push(KeyEvent {
                usage: 38,
                shift: true,
            }),
            ')' => events.push(KeyEvent {
                usage: 39,
                shift: true,
            }),
            other => {
                return Err(AxError::unsupported_text(format!(
                    "US-ASCII control character U+{:04X} isn't typeable by the first slice.",
                    u32::from(other)
                )));
            }
        }
    }
    Ok(events)
}

/// Maximum text accepted over the wire, matching the 64 KiB security cap.
pub const MAX_TEXT_BYTES: usize = 64 * 1024;

pub fn validate_text_size(text: &str) -> Result<(), AxError> {
    if text.len() > MAX_TEXT_BYTES {
        return Err(AxError::protocol(format!(
            "text is {} bytes; the maximum is {MAX_TEXT_BYTES}.",
            text.len()
        )));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn general_maps_to_qwerty_usages() {
        let events = text_to_events("general").unwrap();
        let usages: Vec<u32> = events.iter().map(|event| event.usage).collect();
        assert_eq!(usages, vec![10, 8, 17, 8, 21, 4, 15]);
        assert!(events.iter().all(|event| !event.shift));
    }

    #[test]
    fn shifted_letters_and_symbols_set_shift() {
        assert_eq!(
            text_to_events("A!").unwrap(),
            vec![
                KeyEvent {
                    usage: 4,
                    shift: true
                },
                KeyEvent {
                    usage: 30,
                    shift: true
                }
            ]
        );
    }

    #[test]
    fn enter_tab_space_and_backspace_are_supported() {
        let events = text_to_events(" \n\t\u{8}").unwrap();
        assert_eq!(
            events.iter().map(|event| event.usage).collect::<Vec<_>>(),
            vec![SPACE, ENTER, TAB, BACKSPACE]
        );
    }

    #[test]
    fn non_ascii_is_unsupported_text() {
        for text in ["é", "日本語", "🙂"] {
            let error = text_to_events(text).unwrap_err();
            assert_eq!(error.code, "unsupportedText");
            assert!(!error.sent_input);
        }
    }

    #[test]
    fn text_size_is_capped() {
        let text = "a".repeat(MAX_TEXT_BYTES + 1);
        assert_eq!(validate_text_size(&text).unwrap_err().code, "protocolError");
        assert!(validate_text_size("general").is_ok());
    }
}
