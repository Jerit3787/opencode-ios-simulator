use std::io::{self, Write};
use std::sync::mpsc::{Receiver, TryRecvError, sync_channel};
use std::time::{Duration, Instant};

use sim_core::{CoreError, Display, EncoderConfig, VideoEncoder};

use crate::cli::{Options, USAGE, parse_args};
use crate::error::StreamError;
use crate::frame::write_frame;
use crate::geometry::scaled_dimensions;
use crate::signal;

/// Run the helper and return the process exit code.
pub fn run(args: impl IntoIterator<Item = String>) -> u8 {
    let options = match parse_args(args) {
        Ok(crate::cli::Mode::Run(options)) => options,
        Ok(crate::cli::Mode::Help) => {
            println!("{USAGE}");
            return 0;
        }
        Err(error) => {
            eprintln!("ios-sim-stream: {error}");
            eprintln!("{USAGE}");
            return 2;
        }
    };

    match run_inner(options) {
        Ok(code) => code,
        Err(error) => {
            if error.is_client_gone() {
                eprintln!("ios-sim-stream: client closed the stream");
                return 0;
            }
            eprintln!("ios-sim-stream: {error}");
            error.exit_code()
        }
    }
}

fn run_inner(options: Options) -> Result<u8, StreamError> {
    if options.format == crate::cli::Format::Fmp4 {
        return Err(StreamError::UnsupportedFormat);
    }

    signal::install();
    signal::watch_stdin_pipe();

    eprintln!("control ready");
    let display = match Display::open(&options.udid) {
        Ok(display) => display,
        Err(CoreError::DeviceNotFound(_)) => {
            eprintln!("simulator not found");
            return Ok(3);
        }
        Err(error @ CoreError::DeviceNotBooted { .. }) => {
            eprintln!("{error}");
            return Ok(3);
        }
        Err(error) => return Err(StreamError::Device(error)),
    };
    let (native_width, native_height) = display.screen_size();
    eprintln!(
        "simulator ready: {}x{} surface at scale {}",
        native_width, native_height, options.scale
    );

    let Some((width, height)) = scaled_dimensions(native_width, native_height, options.scale)
    else {
        return Err(StreamError::Init(format!(
            "couldn't scale {native_width}x{native_height} by {}",
            options.scale
        )));
    };
    let config = EncoderConfig::new(width, height, options.fps, options.bitrate)?;
    let (sender, receiver) = sync_channel(64);
    let mut encoder = VideoEncoder::new(config, display.surface(), sender)?;
    eprintln!(
        "stream created: H.264 {width}x{height} at {:.1} Mbps",
        options.bitrate as f64 / 1_000_000.0
    );
    eprintln!("streaming started");

    let started = Instant::now();
    let interval = Duration::from_secs_f64(1.0 / f64::from(options.fps));
    let mut next_frame = Instant::now();
    let mut last_state_check = Instant::now();
    let mut first = true;
    let mut encoded = 0u64;
    let mut written_frames = 0u64;
    let mut written_bytes = 0u64;
    let mut output = io::stdout().lock();
    let stop_reason: &str;

    loop {
        if signal::stop_requested() {
            stop_reason = if signal::stdin_eof_requested() {
                "stdin eof"
            } else {
                "signal"
            };
            break;
        }
        if encoder.client_gone() {
            stop_reason = "client closed";
            break;
        }
        if let Some(error) = encoder.take_error() {
            finish_encoder(
                &mut encoder,
                &receiver,
                &mut output,
                &mut written_frames,
                &mut written_bytes,
            )?;
            return Err(StreamError::Runtime(error));
        }

        drain(
            &receiver,
            &mut output,
            &mut written_frames,
            &mut written_bytes,
        )?;

        if options
            .frames
            .is_some_and(|limit| encoded >= u64::from(limit))
        {
            stop_reason = "frame limit";
            break;
        }
        if last_state_check.elapsed() >= Duration::from_secs(1) {
            last_state_check = Instant::now();
            if !display.is_booted() {
                eprintln!("simulator shut down");
                stop_reason = "simulator shutdown";
                break;
            }
        }

        // The Swift helper and duo-screen-helper push a frame on every tick,
        // not only when the surface seed changes. Preserve that cadence: the
        // pane expects a steady 60 fps stream, and encoders emit tiny P-frames
        // for unchanged surfaces.
        if let Err(error) = encoder.encode(display.surface(), first) {
            finish_encoder(
                &mut encoder,
                &receiver,
                &mut output,
                &mut written_frames,
                &mut written_bytes,
            )?;
            return Err(StreamError::Runtime(error.to_string()));
        }
        first = false;
        encoded += 1;

        next_frame += interval;
        let now = Instant::now();
        if next_frame > now {
            signal::pause(next_frame - now);
        } else if now.duration_since(next_frame) > interval {
            // We fell more than a frame behind; reset the cadence instead of
            // bursting to catch up.
            next_frame = now + interval;
        }
    }

    let elapsed = started.elapsed().as_secs_f64().max(f64::EPSILON);
    finish_encoder(
        &mut encoder,
        &receiver,
        &mut output,
        &mut written_frames,
        &mut written_bytes,
    )?;
    output.flush()?;

    let stats = encoder.stats();
    let fps = stats.samples as f64 / elapsed;
    let megabits = (written_bytes as f64 * 8.0) / elapsed / 1_000_000.0;
    eprintln!(
        "stream stopped ({stop_reason}): {} frames at {width}x{height} in {:.2}s ({fps:.1} fps), {} chunks, {written_frames} written, {megabits:.2} Mbps, {} dropped",
        stats.samples, elapsed, stats.chunks, stats.dropped,
    );
    Ok(0)
}

fn finish_encoder(
    encoder: &mut VideoEncoder,
    receiver: &Receiver<Vec<u8>>,
    output: &mut impl Write,
    frames: &mut u64,
    bytes: &mut u64,
) -> Result<(), StreamError> {
    if let Err(error) = encoder.finish() {
        eprintln!("ios-sim-stream: flush failed: {error}");
    }
    // VTCompressionSessionCompleteFrames returns after the frames are encoded,
    // but the callback channel can still have a few chunks queued.
    std::thread::sleep(Duration::from_millis(100));
    drain(receiver, output, frames, bytes)
}

fn drain(
    receiver: &Receiver<Vec<u8>>,
    output: &mut impl Write,
    frames: &mut u64,
    bytes: &mut u64,
) -> Result<(), StreamError> {
    loop {
        match receiver.try_recv() {
            Ok(payload) => {
                write_frame(output, &payload)?;
                *frames += 1;
                *bytes += payload.len() as u64 + 4;
            }
            Err(TryRecvError::Empty | TryRecvError::Disconnected) => return Ok(()),
        }
    }
}
