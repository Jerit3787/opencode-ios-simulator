use std::io::{self, Write};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::channel;

use sim_core::dtuhid::Dtuhid;
use sim_core::{CoreError, Device};
use sim_protocol::hello::Hello;
use sim_protocol::ndjson::LineReader;
use sim_protocol::response::Response;

use crate::backend::RealBackend;
use crate::{HidService, Input, run_loop};

static SHUTDOWN: AtomicBool = AtomicBool::new(false);

extern "C" fn handle_signal(_signal: libc::c_int) {
    // Only an atomic store: safe to run in a signal handler.
    SHUTDOWN.store(true, Ordering::SeqCst);
}

/// Run the HID command loop. Returns the process exit code.
pub fn run(args: impl IntoIterator<Item = String>) -> u8 {
    let mut udid = None;
    let mut protocol_version = false;
    let mut args = args.into_iter();

    while let Some(argument) = args.next() {
        match argument.as_str() {
            "--udid" => {
                let Some(value) = args.next() else {
                    usage();
                    return 2;
                };
                udid = Some(value);
            }
            "--protocol-version" => protocol_version = true,
            "-h" | "--help" => {
                usage();
                return 0;
            }
            _ => {
                usage();
                return 2;
            }
        }
    }

    if protocol_version {
        let metadata: Hello = crate::hello();
        println!("{}", metadata.to_json());
        return 0;
    }

    let Some(udid) = udid else {
        usage();
        return 2;
    };

    install_signal_handlers();

    let device = match Device::find(&udid) {
        Ok(device) => device,
        Err(error) => {
            let message = match &error {
                CoreError::DeviceNotFound(_) => "simulator not found".to_owned(),
                _ => error.to_string(),
            };
            let _ = emit_ready_error(&message);
            return match error {
                CoreError::DeviceNotFound(_) => 3,
                _ => 5,
            };
        }
    };

    let info = device.info();
    eprintln!(
        "ios-sim-hid: {} {} state={} screen={}x{}@{}",
        info.udid,
        info.device_type_name,
        info.state_string,
        info.main_screen_size.width,
        info.main_screen_size.height,
        info.main_screen_scale
    );

    let dtuhid = match Dtuhid::connect(&device) {
        Ok(dtuhid) => dtuhid,
        Err(error) => {
            let _ = emit_ready_error(&error.to_string());
            return 5;
        }
    };

    let backend = RealBackend::new(device, dtuhid);
    let mut service = HidService::new(backend);

    if let Err(error) = emit_ready() {
        eprintln!("ios-sim-hid: couldn't write the ready line: {error}");
        return 1;
    }

    let (sender, receiver) = channel::<Input>();
    std::thread::spawn(move || {
        let stdin = io::stdin();
        let mut reader = LineReader::new(stdin.lock());
        loop {
            match reader.read_line() {
                Ok(Some(line)) => {
                    if sender.send(Input::Line(line)).is_err() {
                        break;
                    }
                }
                Ok(None) => {
                    let _ = sender.send(Input::Eof);
                    break;
                }
                Err(error) => {
                    let _ = sender.send(Input::Error(error.to_string()));
                    break;
                }
            }
        }
    });

    let mut stdout = io::stdout().lock();
    match run_loop(&receiver, &mut stdout, &mut service, &SHUTDOWN) {
        Ok(()) => 0,
        Err(error) => {
            eprintln!("ios-sim-hid: output failed: {error}");
            1
        }
    }
}

fn install_signal_handlers() {
    // SAFETY: the handler only stores into an atomic.
    unsafe {
        libc::signal(
            libc::SIGTERM,
            handle_signal as *const () as libc::sighandler_t,
        );
        libc::signal(
            libc::SIGINT,
            handle_signal as *const () as libc::sighandler_t,
        );
    }
}

fn emit_ready() -> io::Result<()> {
    let response = Response::Ready {
        transport: "dtuhid".into(),
        live_touch: true,
        features: sim_protocol::default_hid_features(),
    };
    let mut stdout = io::stdout().lock();
    stdout.write_all(response.to_json().as_bytes())?;
    stdout.write_all(b"\n")?;
    stdout.flush()
}

fn emit_ready_error(message: &str) -> io::Result<()> {
    let response = Response::ReadyError {
        error: message.to_owned(),
    };
    let mut stdout = io::stdout().lock();
    stdout.write_all(response.to_json().as_bytes())?;
    stdout.write_all(b"\n")?;
    stdout.flush()
}

fn usage() {
    eprintln!("usage: ios-sim-hid --udid <udid> [--protocol-version]");
    eprintln!("       opencode-sim-native hid --udid <udid>");
}
