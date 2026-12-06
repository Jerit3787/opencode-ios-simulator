use std::io;

use crate::cli::{self, Mode, RunOptions};
use crate::events::EventSink;
use crate::session::{AndroidError, Session, SessionConfig};
use crate::{EXIT_OK, EXIT_USAGE, protocol_hello};

/// Run the scrcpy sidecar. Returns the process exit code.
pub fn run(args: impl IntoIterator<Item = String>) -> u8 {
    match cli::parse_args(args) {
        Ok(Mode::Help) => {
            print!("{}", cli::HELP);
            EXIT_OK
        }
        Ok(Mode::ProtocolVersion) => {
            println!("{}", protocol_hello().to_json());
            EXIT_OK
        }
        Ok(Mode::Run(options)) => run_session(options),
        Err(error) => {
            eprintln!("error: {error}");
            eprintln!("Try --help.");
            EXIT_USAGE
        }
    }
}

fn run_session(options: RunOptions) -> u8 {
    let mut events = EventSink::new(io::stderr());
    let _ = events.hello();

    let config = SessionConfig::from(&options);
    let session = match Session::start(config) {
        Ok(session) => session,
        Err(error) => return fail(&mut events, error),
    };

    let mut stdout = io::stdout().lock();
    match session.run(&mut stdout, &mut events) {
        Ok(_) => EXIT_OK,
        Err(error) => fail(&mut events, error),
    }
}

fn fail(events: &mut EventSink<io::Stderr>, error: AndroidError) -> u8 {
    let code = error.exit_code();
    if code != EXIT_OK {
        let _ = events.error(error.code(), &error.to_string());
    } else {
        let reason = if crate::signal::signal_requested() {
            "signal"
        } else if crate::signal::stdin_eof() {
            "stdin-eof"
        } else {
            "stopped"
        };
        let _ = events.stopped(reason, 0, 0, 0);
    }
    code
}
