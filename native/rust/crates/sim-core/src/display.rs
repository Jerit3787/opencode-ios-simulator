//! Main-display discovery through the private `SimDeviceIO` object graph.
//!
//! The display path is deliberately small: `-[SimDevice io]`, `-ioPorts`, the
//! port's `descriptor`, and the descriptor's `framebufferSurface`. Those are
//! the same selectors FBSimulatorControl and `duo-screen-helper.swift` use.
//! The returned `IOSurface` is retained for the life of the process.

use std::ffi::c_void;
use std::thread;
use std::time::{Duration, Instant};

use objc2::msg_send;
use objc2::rc::autoreleasepool;
use objc2::runtime::{AnyObject, Sel};
use objc2::sel;

use crate::error::CoreError;
use crate::objc::{nsstring_to_string, objc_try, require_selector};
use crate::raw_device::RawDevice;

/// How long to wait for CoreSimulator to publish a framebuffer surface.
pub const SURFACE_TIMEOUT: Duration = Duration::from_secs(8);

/// `kCVPixelFormatType_32BGRA` as a four-character code.
pub const PIXEL_FORMAT_BGRA: u32 = u32::from_be_bytes(*b"BGRA");

type IOSurfaceRef = *mut c_void;
type CFTypeRef = *const c_void;

#[link(name = "IOSurface", kind = "framework")]
unsafe extern "C" {
    fn IOSurfaceGetTypeID() -> usize;
    fn IOSurfaceGetWidth(buffer: IOSurfaceRef) -> usize;
    fn IOSurfaceGetHeight(buffer: IOSurfaceRef) -> usize;
    fn IOSurfaceGetBytesPerRow(buffer: IOSurfaceRef) -> usize;
    fn IOSurfaceGetPixelFormat(buffer: IOSurfaceRef) -> u32;
    fn IOSurfaceGetSeed(buffer: IOSurfaceRef) -> u32;
}

#[link(name = "CoreFoundation", kind = "framework")]
unsafe extern "C" {
    fn CFGetTypeID(value: CFTypeRef) -> usize;
    fn CFRetain(value: CFTypeRef) -> CFTypeRef;
    fn CFRelease(value: CFTypeRef);
}

/// A retained `IOSurface` reference. `CFRelease` runs in `Drop`.
#[derive(Debug)]
pub struct SurfaceRef(*mut c_void);

impl SurfaceRef {
    fn new(raw: *mut c_void) -> Option<Self> {
        if raw.is_null() {
            return None;
        }
        // A proxy can return an object that isn't the IOSurface we expect.
        // Check the CoreFoundation type before calling IOSurface getters.
        // SAFETY: raw is a live CF object if it came from a descriptor; the
        // type check is a read-only query.
        if unsafe { CFGetTypeID(raw) != IOSurfaceGetTypeID() } {
            return None;
        }
        // SAFETY: the type check above established an IOSurface; CFRetain
        // gives this wrapper its own +1 reference.
        let retained = unsafe { CFRetain(raw) };
        if retained.is_null() {
            return None;
        }
        Some(Self(retained.cast_mut()))
    }

    pub fn raw(&self) -> IOSurfaceRef {
        self.0
    }

    pub fn width(&self) -> usize {
        // SAFETY: the reference is live for the lifetime of this value.
        unsafe { IOSurfaceGetWidth(self.0) }
    }

    pub fn height(&self) -> usize {
        // SAFETY: the reference is live for the lifetime of this value.
        unsafe { IOSurfaceGetHeight(self.0) }
    }

    pub fn bytes_per_row(&self) -> usize {
        // SAFETY: the reference is live for the lifetime of this value.
        unsafe { IOSurfaceGetBytesPerRow(self.0) }
    }

    pub fn pixel_format(&self) -> u32 {
        // SAFETY: the reference is live for the lifetime of this value.
        unsafe { IOSurfaceGetPixelFormat(self.0) }
    }

    pub fn seed(&self) -> u32 {
        // SAFETY: the reference is live for the lifetime of this value.
        unsafe { IOSurfaceGetSeed(self.0) }
    }
}

impl Drop for SurfaceRef {
    fn drop(&mut self) {
        // SAFETY: SurfaceRef owns exactly one retain from SurfaceRef::new.
        unsafe { CFRelease(self.0) };
    }
}

/// The main display's current framebuffer surface plus display metadata.
pub struct Display {
    raw: RawDevice,
    surface: SurfaceRef,
}

impl Display {
    /// Find a booted simulator by UDID and wait for its main framebuffer.
    pub fn open(udid: &str) -> Result<Self, CoreError> {
        let raw = RawDevice::find(udid)?;
        Self::with_device(raw)
    }

    /// Wait for the main framebuffer on an already validated device.
    pub fn with_device(raw: RawDevice) -> Result<Self, CoreError> {
        let deadline = Instant::now() + SURFACE_TIMEOUT;
        let mut last_error = None;
        loop {
            match find_main_surface(&raw) {
                Ok(Some(surface)) => {
                    return Ok(Self { raw, surface });
                }
                Ok(None) => {}
                Err(error) => last_error = Some(error),
            }
            if Instant::now() >= deadline {
                return Err(last_error.unwrap_or_else(|| {
                    CoreError::CoreSimulator(
                        "the simulator didn't publish a framebuffer surface within 8 seconds"
                            .into(),
                    )
                }));
            }
            thread::sleep(Duration::from_millis(100));
        }
    }

    pub fn surface(&self) -> &SurfaceRef {
        &self.surface
    }

    pub fn screen_size(&self) -> (usize, usize) {
        (self.surface.width(), self.surface.height())
    }

    pub fn seed(&self) -> u32 {
        self.surface.seed()
    }

    /// Re-read `SimDevice.stateString` and `state`. A shutdown simulator ends
    /// the stream; a lost proxy or an exception is treated the same way.
    pub fn is_booted(&self) -> bool {
        autoreleasepool(|_| {
            objc_try(|| {
                let device = self.raw.pointer();
                require_selector(
                    // SAFETY: the pointer is retained by `self.raw`.
                    unsafe { &*device },
                    sel!(stateString),
                    "SimDevice.stateString",
                )?;
                // SAFETY: live SimDevice.
                let state_text: *mut AnyObject = unsafe { msg_send![device, stateString] };
                // SAFETY: stateString returns an NSString or nil.
                let state = unsafe { nsstring_to_string(state_text) }.unwrap_or_default();
                if !state.is_empty() {
                    return Ok(state.eq_ignore_ascii_case("booted"));
                }
                require_selector(
                    // SAFETY: same retained SimDevice.
                    unsafe { &*device },
                    sel!(state),
                    "SimDevice.state",
                )?;
                // SAFETY: live SimDevice. State 3 is the legacy booted value.
                let state: u64 = unsafe { msg_send![device, state] };
                Ok(state == 3)
            })
            .unwrap_or(false)
        })
    }
}

type Candidate = SurfaceRef;

fn find_main_surface(raw: &RawDevice) -> Result<Option<Candidate>, CoreError> {
    autoreleasepool(|_| {
        objc_try(|| {
            let device = raw.pointer();
            // SAFETY: raw retains a live SimDevice for the duration of the call.
            let device_ref = unsafe { &*device };
            require_selector(device_ref, sel!(io), "SimDevice.io")?;
            // SAFETY: live SimDevice with an `io` getter.
            let io: *mut AnyObject = unsafe { msg_send![device, io] };
            if io.is_null() {
                return Ok(None);
            }
            // SAFETY: io is a SimDeviceIO/SimDeviceIOClient proxy.
            let io_ref = unsafe { &*io };
            require_selector(io_ref, sel!(ioPorts), "SimDeviceIO.ioPorts")?;
            // SAFETY: live SimDeviceIO.
            let ports: *mut AnyObject = unsafe { msg_send![io, ioPorts] };
            if ports.is_null() {
                return Ok(None);
            }
            // SAFETY: ioPorts is an NSArray of port proxies.
            let count: usize = unsafe { msg_send![&*ports, count] };
            let main = raw.screen_size();
            let main_width = main.width.round() as usize;
            let main_height = main.height.round() as usize;

            let mut best: Option<(u32, Candidate)> = None;
            for index in 0..count {
                // SAFETY: index is in range for the live NSArray.
                let port: *mut AnyObject = unsafe { msg_send![&*ports, objectAtIndex: index] };
                if port.is_null() {
                    continue;
                }
                // A single broken port proxy must not hide the display ports.
                let Ok(Some(surface)) = objc_try(|| inspect_port(port)) else {
                    continue;
                };
                if surface.width() == 0 || surface.height() == 0 {
                    continue;
                }
                let matches_main = surface.width() == main_width && surface.height() == main_height;
                let score = u32::from(matches_main);
                if best.as_ref().is_none_or(|(current, _)| score > *current) {
                    best = Some((score, surface));
                }
            }
            Ok(best.map(|(_, surface)| surface))
        })
    })
}

fn inspect_port(port: *mut AnyObject) -> Result<Option<Candidate>, CoreError> {
    // SAFETY: the caller guarantees a live proxy. `performSelector:` is used
    // instead of a direct message because non-display ports advertise a
    // descriptor selector that the underlying proxy doesn't implement; a
    // direct `msg_send!` would trip objc2's debug method check. The Objective-C
    // exception raised by the proxy is caught by the surrounding `objc_try`.
    let descriptor: *mut AnyObject = unsafe { msg_send![port, performSelector: sel!(descriptor)] };
    if descriptor.is_null() {
        return Ok(None);
    }
    Ok(read_surface(descriptor, sel!(framebufferSurface))
        .or_else(|| read_surface(descriptor, sel!(ioSurface))))
}

fn read_surface(descriptor: *mut AnyObject, selector: Sel) -> Option<SurfaceRef> {
    // SAFETY: the descriptor is a live proxy. `performSelector:` forwards to
    // the remote implementation; a missing optional surface raises instead of
    // returning nil, and the caller's `objc_try` converts that to a skip.
    unsafe {
        let surface: *mut AnyObject = msg_send![descriptor, performSelector: selector];
        SurfaceRef::new(surface.cast())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bgra_fourcc_matches_core_video() {
        assert_eq!(PIXEL_FORMAT_BGRA, 0x4247_5241);
    }

    #[test]
    #[ignore = "requires a booted simulator and SIM_UDID"]
    fn opens_the_main_surface() {
        let udid = std::env::var("SIM_UDID").expect("SIM_UDID");
        let display = Display::open(&udid).expect("display");
        let (width, height) = display.screen_size();
        println!(
            "surface {width}x{height} format={:#x} seed={}",
            display.surface().pixel_format(),
            display.seed()
        );
        assert!(width > 0 && height > 0);
        assert_eq!(display.surface().pixel_format(), PIXEL_FORMAT_BGRA);
        assert!(display.is_booted());
    }
}
