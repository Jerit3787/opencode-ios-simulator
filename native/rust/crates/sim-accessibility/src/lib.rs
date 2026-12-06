//! Rust-native iOS Simulator accessibility.
//!
//! The first slice reads the frontmost app's guest accessibility tree through
//! `AccessibilityPlatformTranslation` and CoreSimulator, normalizes it into
//! AXe-compatible rows and `eN` refs, and performs ref/label taps, US-ASCII
//! typing, and screenshots. AXe remains the fallback for web content, Duo,
//! physical devices, non-US layouts, and advanced selectors.

pub mod actions;
pub mod cli;
pub mod display;
pub mod error;
pub mod input;
pub mod model;
pub mod protocol;
pub mod refs;
pub mod screenshot;
pub mod selector;
pub mod serve;
pub mod snapshot;
pub mod typing;

#[cfg(target_os = "macos")]
pub mod sys;

pub use error::AxError;
