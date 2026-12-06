//! `sim-android-scrcpy`: the Android scrcpy session sidecar.
//!
//! Stdout is binary H.264. Everything else is NDJSON on stderr.

use std::env;
use std::io;
use std::process::ExitCode;

use sim_android::cli::{self, Mode, RunOptions};
use sim_android::events::EventSink;
use sim_android::session::{AndroidError, Session, SessionConfig};
use sim_android::{EXIT_OK, EXIT_USAGE, protocol_hello};

fn main() -> ExitCode {
    match cli::parse_args(env::args().skip(1)) {
        Ok(Mode::Help) => {
            print!("{}", cli::HELP);
            ExitCode::from(EXIT_OK)
        }
        Ok(Mode::ProtocolVersion) => {
            println!("{}", protocol_hello().to_json());
            ExitCode::from(EXIT_OK)
        }
        Ok(Mode::Run(options)) => run(options),
        Err(error) => {
            eprintln!("error: {error}");
            eprintln!("Try --help.");
            ExitCode::from(EXIT_USAGE)
        }
    }
}

fn run(options: RunOptions) -> ExitCode {
    let mut events = EventSink::new(io::stderr());

    // Emit the metadata hello before any adb work so a parent can distinguish
    // version/protocol failures from device failures.
    let _ = events.hello();

    let config = SessionConfig::from(&options);
    let session = match Session::start(config) {
        Ok(session) => session,
        Err(error) => return fail(&mut events, error),
    };

    let mut stdout = io::stdout().lock();
    match session.run(&mut stdout, &mut events) {
        Ok(_) => ExitCode::from(EXIT_OK),
        Err(error) => fail(&mut events, error),
    }
}

fn fail(events: &mut EventSink<io::Stderr>, error: AndroidError) -> ExitCode {
    let code = error.exit_code();
    if code != EXIT_OK {
        let _ = events.error(error.code(), &error.to_string());
    } else {
        let reason = if sim_android::signal::signal_requested() {
            "signal"
        } else if sim_android::signal::stdin_eof() {
            "stdin-eof"
        } else {
            "stopped"
        };
        let _ = events.stopped(reason, 0, 0, 0);
    }
    ExitCode::from(code)
}
