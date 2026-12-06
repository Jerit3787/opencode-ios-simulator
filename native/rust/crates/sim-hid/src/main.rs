use std::io::{self, Write};
use std::process::ExitCode;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::channel;

use sim_core::dtuhid::{Dtuhid, IndigoButton, IndigoDigitizer, IndigoKeyboard};
use sim_core::purple::set_orientation;
use sim_core::{CoreError, Device};
use sim_hid::{Backend, HidService, Input, OpError, hello, run_loop};
use sim_protocol::contact::DigitizerEventType;
use sim_protocol::geometry::Point;
use sim_protocol::hello::Hello;
use sim_protocol::ndjson::LineReader;
use sim_protocol::request::Orientation;
use sim_protocol::response::Response;

static SHUTDOWN: AtomicBool = AtomicBool::new(false);

extern "C" fn handle_signal(_signal: libc::c_int) {
    // Only an atomic store: safe to run in a signal handler.
    SHUTDOWN.store(true, Ordering::SeqCst);
}

struct RealBackend {
    device: Device,
    dtuhid: Dtuhid,
}

impl Backend for RealBackend {
    fn ping(&mut self) -> Result<(), OpError> {
        if self.dtuhid.is_healthy() {
            Ok(())
        } else {
            Err(OpError::new(
                "transport_unavailable",
                "the DTUHID connection is no longer usable",
            ))
        }
    }

    fn send_touch(
        &mut self,
        event_type: DigitizerEventType,
        point_one: Point,
        point_two: Option<Point>,
    ) -> Result<(), OpError> {
        self.dtuhid
            .send_touch(&IndigoDigitizer::touch(event_type, point_one, point_two))
            .map_err(OpError::from)
    }

    fn button(&mut self, usage_page: u64, usage_code: u64, state: u64) -> Result<(), OpError> {
        self.dtuhid
            .send_button(&IndigoButton::new(usage_page, usage_code, state))
            .map_err(OpError::from)
    }

    fn key(&mut self, usage_code: u32, state: u64) -> Result<(), OpError> {
        self.dtuhid
            .send_keyboard(&IndigoKeyboard::new(usage_code, state))
            .map_err(OpError::from)
    }

    fn orientation(&mut self, orientation: Orientation) -> Result<(), OpError> {
        set_orientation(&self.device, orientation).map_err(OpError::from)
    }

    fn keyboard(&mut self, enabled: bool) -> Result<(), OpError> {
        self.device
            .set_hardware_keyboard_enabled(enabled)
            .map_err(OpError::from)
    }

    fn slow_animations(&mut self, enabled: bool) -> Result<(), OpError> {
        self.device
            .set_slow_animations(enabled)
            .map_err(OpError::from)
    }

    fn flush(&mut self) -> Result<(), OpError> {
        self.dtuhid.drain().map_err(OpError::from)
    }
}

fn main() -> ExitCode {
    let mut udid = None;
    let mut protocol_version = false;
    let mut args = std::env::args().skip(1);

    while let Some(argument) = args.next() {
        match argument.as_str() {
            "--udid" => {
                let Some(value) = args.next() else {
                    usage();
                    return ExitCode::from(2);
                };
                udid = Some(value);
            }
            "--protocol-version" => protocol_version = true,
            "-h" | "--help" => {
                usage();
                return ExitCode::SUCCESS;
            }
            _ => {
                usage();
                return ExitCode::from(2);
            }
        }
    }

    if protocol_version {
        let metadata: Hello = hello();
        println!("{}", metadata.to_json());
        return ExitCode::SUCCESS;
    }

    let Some(udid) = udid else {
        usage();
        return ExitCode::from(2);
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
                CoreError::DeviceNotFound(_) => ExitCode::from(3),
                _ => ExitCode::from(5),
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
            return ExitCode::from(5);
        }
    };

    let backend = RealBackend { device, dtuhid };
    let mut service = HidService::new(backend);

    if let Err(error) = emit_ready() {
        eprintln!("ios-sim-hid: couldn't write the ready line: {error}");
        return ExitCode::from(1);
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
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("ios-sim-hid: output failed: {error}");
            ExitCode::from(1)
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
}
