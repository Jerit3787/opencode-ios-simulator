//! Newline-delimited JSON server over stdio.

use std::io::{self, Write};
use std::sync::atomic::{AtomicBool, Ordering};

use serde_json::{Value, json};
use sim_protocol::ndjson::LineReader;

use crate::actions::Session;
use crate::error::AxError;
use crate::input::{CoreHidInput, DeferredInput};
use crate::protocol::{self, RawRequest};
use crate::selector::TargetSelector;
use crate::sys::{AxRuntime, RuntimeSource};

pub const MAX_MESSAGE_BYTES: usize = 16 * 1024 * 1024;

static SHUTDOWN: AtomicBool = AtomicBool::new(false);

extern "C" fn handle_signal(_signal: libc::c_int) {
    SHUTDOWN.store(true, Ordering::SeqCst);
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

pub fn run(udid: &str) -> i32 {
    install_signal_handlers();
    let runtime = match AxRuntime::open(udid) {
        Ok(runtime) => runtime,
        Err(error) => {
            let line = protocol::error(json!(0), &error);
            let _ = write_line(&mut io::stdout().lock(), &line);
            return crate::error::process_exit_code(&error);
        }
    };
    let input = DeferredInput::new(CoreHidInput::connect(runtime.device()));
    let mut session = Session::new(RuntimeSource::new(runtime), input);
    let _ = session.enable_persistence(udid);

    let stdin = io::stdin();
    let mut reader = LineReader::with_max_line_bytes(stdin.lock(), MAX_MESSAGE_BYTES);
    let mut stdout = io::stdout().lock();
    loop {
        if SHUTDOWN.load(Ordering::SeqCst) {
            break;
        }
        let line = match reader.read_line() {
            Ok(Some(line)) => line,
            Ok(None) => break,
            Err(error) => {
                let error = AxError::protocol(error.to_string());
                if write_line(&mut stdout, &protocol::error(json!(0), &error)).is_err() {
                    break;
                }
                continue;
            }
        };
        if line.trim().is_empty() {
            continue;
        }
        let request = match RawRequest::parse(&line) {
            Ok(request) => request,
            Err(error) => {
                // A parse failure after valid JSON (bad protocol version, empty
                // op) must still echo the caller's correlation ID.
                let id = request_id(&line);
                if write_line(&mut stdout, &protocol::error(id, &error)).is_err() {
                    break;
                }
                continue;
            }
        };
        let id = request.id_value();
        if request.op == "accessibility.shutdown" {
            let _ = write_line(&mut stdout, &protocol::ok(id, json!({"ok": true})));
            break;
        }
        let is_hello = request.op == "hello";
        let response = match handle(&mut session, request) {
            Ok(result) if is_hello => protocol::hello_response(id, result),
            Ok(result) => protocol::ok(id, result),
            Err(error) => protocol::error(id, &error),
        };
        if write_line(&mut stdout, &response).is_err() {
            break;
        }
    }
    0
}

fn handle(
    session: &mut Session<RuntimeSource, DeferredInput>,
    request: RawRequest,
) -> Result<Value, AxError> {
    match request.op.as_str() {
        "hello" => {
            let runtime = session.source().runtime();
            let display = serde_json::to_value(runtime.display())
                .map_err(|error| AxError::internal(error.to_string()))?;
            let frameworks = runtime
                .doctor()
                .get("frameworks")
                .cloned()
                .unwrap_or_else(|| json!({}));
            Ok(protocol::hello_metadata(
                env!("CARGO_PKG_VERSION"),
                option_env!("GIT_COMMIT").unwrap_or("unknown"),
                Some(runtime.udid()),
                Some(&runtime.display().boot_id),
                Some(&display),
                frameworks,
            ))
        }
        "ping" => Ok(json!({"pong": true})),
        "doctor" => Ok(session.source().runtime().doctor()),
        "accessibility.describe" => {
            let row_offset = request.row_offset.unwrap_or(0);
            let row_limit = request.row_limit.unwrap_or(0);
            if row_offset > 12_288 {
                return Err(AxError::protocol("rowOffset exceeds 12288"));
            }
            if row_limit > 64 {
                return Err(AxError::protocol("rowLimit exceeds 64"));
            }
            session.describe(
                request.describe_mode(),
                request.since_hash.as_deref(),
                request.expected_pid,
                Some(row_offset),
                Some(row_limit),
            )
        }
        "accessibility.tap" => {
            if let Some(reference) = &request.reference {
                let Some(snapshot_id) = &request.snapshot_id else {
                    return Err(AxError::protocol(
                        "accessibility.tap with ref needs a snapshotID",
                    ));
                };
                session.tap_ref(snapshot_id, reference, request.hold)
            } else if request.label.is_some() || request.target_id.is_some() {
                let selector = TargetSelector {
                    label: request.label,
                    identifier: request.target_id,
                    element_type: request.element_type,
                };
                session.tap_selector(&selector, request.hold)
            } else {
                Err(AxError::protocol(
                    "accessibility.tap needs ref plus snapshotID, or label/id",
                ))
            }
        }
        "accessibility.type" => {
            let text = request
                .text
                .as_deref()
                .ok_or_else(|| AxError::protocol("accessibility.type needs text"))?;
            if request.focus == Some(true) {
                return Err(AxError::unsupported_op(
                    "focus:true isn't implemented in the first slice; focus the field first",
                ));
            }
            if request
                .layout
                .as_deref()
                .is_some_and(|layout| layout != "us" && layout != "auto")
            {
                return Err(AxError::unsupported_op(
                    "only the US keyboard layout is implemented in the first slice",
                ));
            }
            session.type_text(text, request.snapshot_id.as_deref())
        }
        "accessibility.screenshot" => {
            let path = request
                .screenshot_path()
                .ok_or_else(|| AxError::protocol("accessibility.screenshot needs path"))?;
            let runtime = session.source().runtime();
            let output = crate::screenshot::resolve_output(path)?;
            crate::screenshot::capture(runtime.udid(), &output, runtime.display())
        }
        "accessibility.hello" => Err(AxError::unsupported_op(
            "use the top-level hello op instead",
        )),
        other if other.starts_with("accessibility.") => Err(AxError::unsupported_op(format!(
            "{other} isn't implemented by this helper"
        ))),
        other => Err(AxError::unsupported_op(format!("unknown op {other:?}"))),
    }
}

fn request_id(line: &str) -> Value {
    serde_json::from_str::<Value>(line)
        .ok()
        .and_then(|value| value.get("id").cloned())
        .unwrap_or_else(|| json!(0))
}

fn write_line(writer: &mut impl Write, value: &Value) -> io::Result<()> {
    let mut text = serde_json::to_string(value).unwrap_or_else(|error| {
        json!({
            "ok": false,
            "error": {
                "code": "internal",
                "message": format!("couldn't serialize the response: {error}"),
                "retryable": false,
                "sentInput": false,
            }
        })
        .to_string()
    });
    if text.len() > MAX_MESSAGE_BYTES {
        text = protocol::error(
            value.get("id").cloned().unwrap_or_else(|| json!(0)),
            &AxError::response_too_large(format!(
                "response is {} bytes; the maximum is {MAX_MESSAGE_BYTES}",
                text.len()
            )),
        )
        .to_string();
    }
    writer.write_all(text.as_bytes())?;
    writer.write_all(b"\n")?;
    writer.flush()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_control_message_cap_is_sixteen_mib() {
        assert_eq!(MAX_MESSAGE_BYTES, 16 * 1024 * 1024);
    }

    #[test]
    fn protocol_errors_keep_the_request_id() {
        assert_eq!(
            request_id(r#"{"id":41,"op":"ping","protocol":2}"#),
            json!(41)
        );
        assert_eq!(request_id(r#"{"id":"abc","op":""}"#), json!("abc"));
        assert_eq!(request_id("not json"), json!(0));
    }

    #[test]
    fn oversized_responses_become_structured_errors() {
        let mut output = Vec::new();
        let huge = json!({"ok": true, "id": 7, "result": "x".repeat(MAX_MESSAGE_BYTES + 1)});
        write_line(&mut output, &huge).unwrap();
        let value: Value = serde_json::from_slice(&output).unwrap();
        assert_eq!(value["ok"], false);
        assert_eq!(value["error"]["code"], "responseTooLarge");
    }
}
