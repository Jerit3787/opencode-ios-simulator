//! Clean-stop plumbing for the video helper.
//!
//! `src/stream.ts` sends `SIGINT` when the HTTP response closes and may send
//! `SIGTERM` during dispose. Both set a lock-free stop flag polled by the
//! frame loop. Stdin is normally `/dev/null` (`stdio: ["ignore", ...]`), so it
//! is watched only when it really is a pipe; a pipe EOF is also a stop request.

use std::io::Read;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;
use std::time::Duration;

static STOP: AtomicBool = AtomicBool::new(false);
static STDIN_EOF: AtomicBool = AtomicBool::new(false);

pub fn stop_requested() -> bool {
    STOP.load(Ordering::SeqCst)
}

pub fn stdin_eof_requested() -> bool {
    STDIN_EOF.load(Ordering::SeqCst)
}

/// Install SIGINT/SIGTERM/SIGHUP handlers. Safe to call more than once.
pub fn install() {
    #[cfg(unix)]
    unix::install();
}

/// Watch a piped stdin for EOF. `stdio: ["ignore", ...]` gives `/dev/null`,
/// not a FIFO, so the normal TypeScript spawn is unaffected.
pub fn watch_stdin_pipe() {
    #[cfg(unix)]
    {
        use std::os::unix::fs::FileTypeExt;

        let Ok(metadata) = std::fs::metadata("/dev/fd/0") else {
            return;
        };
        if !metadata.file_type().is_fifo() {
            return;
        }
        thread::spawn(|| {
            let mut stdin = std::io::stdin().lock();
            let mut byte = [0u8; 1];
            loop {
                match stdin.read(&mut byte) {
                    Ok(0) => break,
                    Ok(_) => {}
                    Err(error) if error.kind() == std::io::ErrorKind::Interrupted => {}
                    Err(_) => break,
                }
            }
            STOP.store(true, Ordering::SeqCst);
            STDIN_EOF.store(true, Ordering::SeqCst);
        });
    }
}

/// Sleep in short slices so a signal stops the loop promptly.
pub fn pause(duration: Duration) {
    let deadline = std::time::Instant::now() + duration;
    while !stop_requested() {
        let remaining = deadline.saturating_duration_since(std::time::Instant::now());
        if remaining.is_zero() {
            break;
        }
        thread::sleep(remaining.min(Duration::from_millis(10)));
    }
}

#[cfg(unix)]
mod unix {
    use std::os::raw::c_int;

    const SIGHUP: c_int = 1;
    const SIGINT: c_int = 2;
    const SIGTERM: c_int = 15;

    unsafe extern "C" {
        fn signal(signum: c_int, handler: usize) -> usize;
    }

    pub fn install() {
        // SAFETY: `handle` is a valid C function pointer of the shape `signal`
        // expects. The handler only performs an atomic store.
        unsafe {
            signal(SIGHUP, handle as *const () as usize);
            signal(SIGINT, handle as *const () as usize);
            signal(SIGTERM, handle as *const () as usize);
        }
    }

    extern "C" fn handle(_signal: c_int) {
        super::STOP.store(true, std::sync::atomic::Ordering::SeqCst);
    }
}
