//! Process-stop plumbing: stdin EOF, SIGINT, SIGTERM, and SIGHUP.
//!
//! A binary-stdout helper must stop cleanly when its parent dies. The protocol
//! is intentionally tiny: stdin is never read for commands; EOF means stop.
//! Signals set an atomic flag that the socket read loop polls between reads.

use std::io::Read;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;
use std::time::Duration;

static SIGNAL_STOP: AtomicBool = AtomicBool::new(false);
static STDIN_EOF: AtomicBool = AtomicBool::new(false);

pub fn signal_requested() -> bool {
    SIGNAL_STOP.load(Ordering::SeqCst)
}

pub fn stdin_eof() -> bool {
    STDIN_EOF.load(Ordering::SeqCst)
}

/// Install SIGINT/SIGTERM/SIGHUP handlers. Safe to call more than once.
pub fn install() {
    #[cfg(unix)]
    unix::install();
}

/// Translate the global signal flag into the caller's local stop token.
pub fn watch_signals(stop: Arc<AtomicBool>) {
    thread::spawn(move || {
        loop {
            if signal_requested() {
                stop.store(true, Ordering::SeqCst);
                break;
            }
            thread::sleep(Duration::from_millis(20));
        }
    });
}

/// Treat stdin EOF as a stop request. The thread blocks until the parent closes
/// the pipe; it is intentionally detached and exits with the process.
pub fn watch_stdin(stop: Arc<AtomicBool>) {
    thread::spawn(move || {
        let mut stdin = std::io::stdin().lock();
        let mut byte = [0u8; 1];
        loop {
            match stdin.read(&mut byte) {
                Ok(0) => {
                    STDIN_EOF.store(true, Ordering::SeqCst);
                    stop.store(true, Ordering::SeqCst);
                    break;
                }
                Ok(_) => {}
                Err(error) if error.kind() == std::io::ErrorKind::Interrupted => {}
                Err(_) => {
                    STDIN_EOF.store(true, Ordering::SeqCst);
                    stop.store(true, Ordering::SeqCst);
                    break;
                }
            }
        }
    });
}

#[cfg(unix)]
mod unix {
    use std::os::raw::c_int;
    use std::sync::atomic::Ordering;

    const SIGHUP: c_int = 1;
    const SIGINT: c_int = 2;
    const SIGTERM: c_int = 15;

    unsafe extern "C" {
        fn signal(signum: c_int, handler: usize) -> usize;
    }

    pub fn install() {
        // SAFETY: `handle` is a valid C function pointer of the shape `signal`
        // expects. The handler only performs a lock-free atomic store, which is
        // async-signal-safe on the supported platforms.
        unsafe {
            signal(SIGHUP, handle as *const () as usize);
            signal(SIGINT, handle as *const () as usize);
            signal(SIGTERM, handle as *const () as usize);
        }
    }

    extern "C" fn handle(_signal: c_int) {
        super::SIGNAL_STOP.store(true, Ordering::SeqCst);
    }
}
