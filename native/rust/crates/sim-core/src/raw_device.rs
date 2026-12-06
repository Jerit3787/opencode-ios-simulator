//! A retained raw `SimDevice` pointer for private frameworks that need the
//! Objective-C object itself rather than a typed CoreSimulator operation.
//!
//! `device::Device` deliberately keeps its `SimDevice` private. The
//! accessibility bridge has to pass that exact object to
//! `sendAccessibilityRequestAsync:completionQueue:completionHandler:`, so this
//! module re-discovers and retains the object and exposes it as a pointer. The
//! public `Device` is held alongside it for the validated `DeviceInfo` and to
//! keep CoreSimulator loaded.

use std::path::Path;
use std::ptr::null_mut;

use objc2::msg_send;
use objc2::rc::Retained;
use objc2::rc::autoreleasepool;
use objc2::runtime::{AnyClass, AnyObject};

use crate::device::Device;
use crate::error::CoreError;
use crate::objc::{error_message, nsstring_to_string, objc_try};

/// A retained `SimDevice` that can be handed to private frameworks.
pub struct RawDevice {
    probe: Device,
    device: Retained<AnyObject>,
    _context: Retained<AnyObject>,
    _device_set: Retained<AnyObject>,
}

impl RawDevice {
    /// Validate the device through `sim_core::Device` first, then retain the
    /// matching raw `SimDevice` object.
    pub fn find(udid: &str) -> Result<Self, CoreError> {
        let probe = Device::find(udid)?;
        let developer_dir = probe.developer_dir().to_path_buf();
        let (device, context, device_set) =
            autoreleasepool(|_| objc_try(|| discover(udid, &developer_dir)))?;
        Ok(Self {
            probe,
            device,
            _context: context,
            _device_set: device_set,
        })
    }

    pub fn info(&self) -> &crate::device::DeviceInfo {
        self.probe.info()
    }

    /// The validated public device handle, for the existing DTUHID path.
    pub fn device(&self) -> &Device {
        &self.probe
    }

    pub fn screen_size(&self) -> sim_protocol::geometry::Size {
        self.probe.screen_size()
    }

    pub fn screen_scale(&self) -> f64 {
        self.probe.screen_scale()
    }

    pub fn developer_dir(&self) -> &Path {
        self.probe.developer_dir()
    }

    /// The live `SimDevice *`. The pointer is valid for as long as this value
    /// is alive and retained.
    pub fn pointer(&self) -> *mut AnyObject {
        &*self.device as *const AnyObject as *mut AnyObject
    }
}

type RawParts = (
    Retained<AnyObject>,
    Retained<AnyObject>,
    Retained<AnyObject>,
);

fn discover(udid: &str, developer_dir: &Path) -> Result<RawParts, CoreError> {
    let context_class = AnyClass::get(c"SimServiceContext")
        .ok_or_else(|| CoreError::CoreSimulator("SimServiceContext isn't available".into()))?;
    let developer_dir_text = developer_dir
        .to_str()
        .ok_or_else(|| CoreError::DeveloperDir("the path isn't valid UTF-8".into()))?;
    let developer_dir_ns = crate::objc::nsstring(developer_dir_text)?;

    let mut error: *mut AnyObject = null_mut();
    // SAFETY: the class method is guarded by objc_try and the error slot is valid.
    let context: *mut AnyObject = unsafe {
        msg_send![
            context_class,
            sharedServiceContextForDeveloperDir: &*developer_dir_ns,
            error: &mut error
        ]
    };
    if context.is_null() {
        // SAFETY: error is null or a live NSError.
        return Err(CoreError::CoreSimulator(unsafe { error_message(error) }));
    }
    // SAFETY: the shared context is +0; retain it for the returned value.
    let context = unsafe { Retained::retain(context) }
        .ok_or_else(|| CoreError::CoreSimulator("couldn't retain SimServiceContext".into()))?;

    error = null_mut();
    // SAFETY: live context, valid error slot.
    let device_set: *mut AnyObject =
        unsafe { msg_send![&*context, defaultDeviceSetWithError: &mut error] };
    if device_set.is_null() {
        // SAFETY: error is null or a live NSError.
        return Err(CoreError::CoreSimulator(unsafe { error_message(error) }));
    }
    // SAFETY: the default set is +0; retain it.
    let device_set = unsafe { Retained::retain(device_set) }
        .ok_or_else(|| CoreError::CoreSimulator("couldn't retain SimDeviceSet".into()))?;

    // SAFETY: live SimDeviceSet.
    let devices: *mut AnyObject = unsafe { msg_send![&*device_set, devices] };
    if devices.is_null() {
        return Err(CoreError::DeviceNotFound(udid.to_owned()));
    }

    // SAFETY: devices is a live NSArray.
    let count: usize = unsafe { msg_send![&*devices, count] };
    for index in 0..count {
        // SAFETY: index is in range.
        let candidate: *mut AnyObject = unsafe { msg_send![&*devices, objectAtIndex: index] };
        if candidate.is_null() {
            continue;
        }
        // SAFETY: candidate is a SimDevice.
        let uuid: *mut AnyObject = unsafe { msg_send![&*candidate, UDID] };
        if uuid.is_null() {
            continue;
        }
        // SAFETY: uuid is an NSUUID.
        let text: *mut AnyObject = unsafe { msg_send![&*uuid, UUIDString] };
        // SAFETY: text is null or an NSString.
        if unsafe { nsstring_to_string(text) }.is_some_and(|value| value.eq_ignore_ascii_case(udid))
        {
            // SAFETY: candidate is live and belongs to the retained device set.
            let device = unsafe { Retained::retain(candidate) }
                .ok_or_else(|| CoreError::DeviceNotFound(udid.to_owned()))?;
            return Ok((device, context, device_set));
        }
    }

    Err(CoreError::DeviceNotFound(udid.to_owned()))
}
