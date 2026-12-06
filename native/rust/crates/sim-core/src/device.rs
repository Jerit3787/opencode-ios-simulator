use std::ffi::CString;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::ptr::null_mut;
use std::sync::OnceLock;

use objc2::rc::Retained;
use objc2::rc::autoreleasepool;
use objc2::runtime::{AnyClass, AnyObject, Bool};
use objc2::{msg_send, sel};
use objc2_core_foundation::CGSize;

use sim_protocol::geometry::Size;

use crate::error::CoreError;
use crate::objc::{error_message, nsstring, nsstring_to_string, objc_try, require_selector};

pub const DIGITIZER_SERVICE: &str = "com.apple.coredevice.feature.remote.hid.digitizer";
pub const PURPLE_WORKSPACE_SERVICE: &str = "PurpleWorkspacePort";

static FRAMEWORK: OnceLock<Result<(), String>> = OnceLock::new();

/// The public facts about a simulator needed for HID normalization.
#[derive(Debug, Clone, PartialEq)]
pub struct DeviceInfo {
    pub udid: String,
    pub name: String,
    pub state: u64,
    pub state_string: String,
    pub device_type_name: String,
    pub main_screen_size: Size,
    pub main_screen_scale: f64,
}

impl DeviceInfo {
    pub fn is_booted(&self) -> bool {
        self.state_string.eq_ignore_ascii_case("booted") || self.state == 3
    }
}

/// A retained `SimDevice` plus the service context and device set that keep it
/// alive. All private calls are guarded by [`objc_try`].
pub struct Device {
    device: Retained<AnyObject>,
    _context: Retained<AnyObject>,
    _device_set: Retained<AnyObject>,
    info: DeviceInfo,
    developer_dir: PathBuf,
}

impl Device {
    /// Resolve the developer dir, load CoreSimulator, and find a booted device
    /// by UDID.
    pub fn find(udid: &str) -> Result<Self, CoreError> {
        let developer_dir = developer_dir()?;
        ensure_loaded(&developer_dir)?;
        autoreleasepool(|_| objc_try(|| discover(udid, &developer_dir)))
    }

    pub fn info(&self) -> &DeviceInfo {
        &self.info
    }

    pub fn screen_size(&self) -> Size {
        self.info.main_screen_size
    }

    pub fn screen_scale(&self) -> f64 {
        self.info.main_screen_scale
    }

    pub fn developer_dir(&self) -> &Path {
        &self.developer_dir
    }

    /// Look up a Mach service in the simulator's bootstrap namespace.
    pub fn lookup(&self, service: &str) -> Result<u32, CoreError> {
        objc_try(|| {
            require_selector(&self.device, sel!(lookup:error:), "lookup:error:")?;
            let service_ns = nsstring(service)?;
            let mut error: *mut AnyObject = null_mut();
            // SAFETY: self.device is a live SimDevice and the error out-param
            // is a valid NSError pointer slot.
            let port: u32 = unsafe {
                msg_send![
                    &*self.device,
                    lookup: &*service_ns,
                    error: &mut error
                ]
            };
            if port == 0 {
                // SAFETY: error is either null or a live NSError.
                let message = unsafe { error_message(error) };
                return Err(CoreError::LookupFailed {
                    service: service.to_owned(),
                    message,
                });
            }
            Ok(port)
        })
    }

    pub fn lookup_digitizer(&self) -> Result<u32, CoreError> {
        self.lookup(DIGITIZER_SERVICE)
    }

    pub fn set_hardware_keyboard_enabled(&self, enabled: bool) -> Result<(), CoreError> {
        objc_try(|| {
            require_selector(
                &self.device,
                sel!(setHardwareKeyboardEnabled:keyboardType:error:),
                "setHardwareKeyboardEnabled:keyboardType:error:",
            )?;
            let mut error: *mut AnyObject = null_mut();
            // SAFETY: live SimDevice, valid BOOL/byte arguments and NSError slot.
            let ok: Bool = unsafe {
                msg_send![
                    &*self.device,
                    setHardwareKeyboardEnabled: Bool::new(enabled),
                    keyboardType: 0u8,
                    error: &mut error
                ]
            };
            if ok.as_bool() {
                Ok(())
            } else {
                // SAFETY: error is either null or a live NSError.
                Err(CoreError::CoreSimulator(unsafe { error_message(error) }))
            }
        })
    }

    /// Slow animations are a guest UIKit setting. The installed
    /// `setCADebugOption:enabled:` has the runtime encoding
    /// `v24@0:8I16B20` (a numeric option, void return), not the string/Bool
    /// signature in the dumped header, so use the same defaults key and
    /// Darwin notification as Xcode's SimulatorDeviceKitPlugin.
    pub fn set_slow_animations(&self, enabled: bool) -> Result<(), CoreError> {
        let udid = &self.info.udid;
        run_simctl(
            udid,
            &[
                "defaults",
                "write",
                "com.apple.UIKit",
                "SimulatorSlowMotionAnimationState",
                "-bool",
                if enabled { "YES" } else { "NO" },
            ],
        )?;
        run_simctl(
            udid,
            &[
                "notifyutil",
                "-p",
                "com.apple.UIKit.SimulatorSlowMotionAnimationState",
            ],
        )?;

        let value = run_simctl_output(
            udid,
            &[
                "defaults",
                "read",
                "com.apple.UIKit",
                "SimulatorSlowMotionAnimationState",
            ],
        )?;
        let expected = if enabled { "1" } else { "0" };
        if value.trim() != expected {
            return Err(CoreError::CoreSimulator(format!(
                "the slow animation default didn't stick (expected {expected}, got {})",
                value.trim()
            )));
        }
        Ok(())
    }
}

fn run_simctl(udid: &str, arguments: &[&str]) -> Result<(), CoreError> {
    let output = std::process::Command::new("/usr/bin/xcrun")
        .arg("simctl")
        .arg("spawn")
        .arg(udid)
        .args(arguments)
        .output()
        .map_err(|error| CoreError::CoreSimulator(format!("couldn't run simctl: {error}")))?;
    if output.status.success() {
        Ok(())
    } else {
        Err(CoreError::CoreSimulator(format!(
            "simctl {} failed: {}",
            arguments.join(" "),
            String::from_utf8_lossy(&output.stderr).trim()
        )))
    }
}

fn run_simctl_output(udid: &str, arguments: &[&str]) -> Result<String, CoreError> {
    let output = std::process::Command::new("/usr/bin/xcrun")
        .arg("simctl")
        .arg("spawn")
        .arg(udid)
        .args(arguments)
        .output()
        .map_err(|error| CoreError::CoreSimulator(format!("couldn't run simctl: {error}")))?;
    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).into_owned())
    } else {
        Err(CoreError::CoreSimulator(format!(
            "simctl {} failed: {}",
            arguments.join(" "),
            String::from_utf8_lossy(&output.stderr).trim()
        )))
    }
}

fn discover(udid: &str, developer_dir: &Path) -> Result<Device, CoreError> {
    let context_class = AnyClass::get(c"SimServiceContext")
        .ok_or_else(|| CoreError::CoreSimulator("SimServiceContext isn't available".into()))?;
    let developer_dir_text = developer_dir
        .to_str()
        .ok_or_else(|| CoreError::DeveloperDir("the path isn't valid UTF-8".into()))?;
    let developer_dir_ns = nsstring(developer_dir_text)?;

    let mut error: *mut AnyObject = null_mut();
    // SAFETY: the class method is guarded by objc_try. The error slot is valid.
    let context: *mut AnyObject = unsafe {
        msg_send![
            context_class,
            sharedServiceContextForDeveloperDir: &*developer_dir_ns,
            error: &mut error
        ]
    };
    if context.is_null() {
        // SAFETY: error is either null or a live NSError.
        return Err(CoreError::CoreSimulator(unsafe { error_message(error) }));
    }
    // SAFETY: the shared context is +0; retain it for the life of this Device.
    let context = unsafe { Retained::retain(context) }
        .ok_or_else(|| CoreError::CoreSimulator("couldn't retain SimServiceContext".into()))?;

    error = null_mut();
    // SAFETY: context is live; the error slot is valid.
    let device_set: *mut AnyObject =
        unsafe { msg_send![&*context, defaultDeviceSetWithError: &mut error] };
    if device_set.is_null() {
        // SAFETY: error is either null or a live NSError.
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
    let mut found: Option<*mut AnyObject> = None;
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
        // SAFETY: text is an NSString (or null).
        if unsafe { nsstring_to_string(text) }.is_some_and(|value| value.eq_ignore_ascii_case(udid))
        {
            found = Some(candidate);
            break;
        }
    }

    let candidate = found.ok_or_else(|| CoreError::DeviceNotFound(udid.to_owned()))?;
    // SAFETY: found points at a live SimDevice in the array.
    let device = unsafe { Retained::retain(candidate) }
        .ok_or_else(|| CoreError::DeviceNotFound(udid.to_owned()))?;

    let info = read_info(&device)?;
    if !info.is_booted() {
        return Err(CoreError::DeviceNotBooted {
            udid: udid.to_owned(),
            state: info.state_string.clone(),
        });
    }

    Ok(Device {
        device,
        _context: context,
        _device_set: device_set,
        info,
        developer_dir: developer_dir.to_path_buf(),
    })
}

fn read_info(device: &AnyObject) -> Result<DeviceInfo, CoreError> {
    require_selector(device, sel!(UDID), "UDID")?;
    require_selector(device, sel!(name), "name")?;
    require_selector(device, sel!(state), "state")?;
    require_selector(device, sel!(stateString), "stateString")?;
    require_selector(device, sel!(deviceType), "deviceType")?;

    // SAFETY: every call is a documented SimDevice/SimDeviceType getter.
    let uuid: *mut AnyObject = unsafe { msg_send![device, UDID] };
    let uuid_text: *mut AnyObject = unsafe { msg_send![&*uuid, UUIDString] };
    let udid = unsafe { nsstring_to_string(uuid_text) }
        .ok_or_else(|| CoreError::CoreSimulator("the device UDID isn't readable".into()))?;

    let name: *mut AnyObject = unsafe { msg_send![device, name] };
    let name = unsafe { nsstring_to_string(name) }.unwrap_or_default();

    let state: u64 = unsafe { msg_send![device, state] };
    let state_text: *mut AnyObject = unsafe { msg_send![device, stateString] };
    let state_string = unsafe { nsstring_to_string(state_text) }.unwrap_or_default();

    let device_type: *mut AnyObject = unsafe { msg_send![device, deviceType] };
    if device_type.is_null() {
        return Err(CoreError::CoreSimulator(
            "the device type isn't available".into(),
        ));
    }
    // SAFETY: device_type was checked for null above and is alive for the
    // duration of the autorelease pool.
    let device_type_ref = unsafe { &*device_type };
    require_selector(device_type_ref, sel!(name), "SimDeviceType.name")?;
    require_selector(
        device_type_ref,
        sel!(mainScreenSize),
        "SimDeviceType.mainScreenSize",
    )?;
    require_selector(
        device_type_ref,
        sel!(mainScreenScale),
        "SimDeviceType.mainScreenScale",
    )?;

    let type_name: *mut AnyObject = unsafe { msg_send![&*device_type, name] };
    let device_type_name = unsafe { nsstring_to_string(type_name) }.unwrap_or_default();
    let size: CGSize = unsafe { msg_send![&*device_type, mainScreenSize] };
    let scale: f32 = unsafe { msg_send![&*device_type, mainScreenScale] };

    let main_screen_size = Size::new(size.width, size.height);
    if !main_screen_size.is_valid() || !scale.is_finite() || scale <= 0.0 {
        return Err(CoreError::CoreSimulator(format!(
            "the device type reported invalid geometry ({}x{}, scale {scale})",
            size.width, size.height
        )));
    }

    Ok(DeviceInfo {
        udid,
        name,
        state,
        state_string,
        device_type_name,
        main_screen_size,
        main_screen_scale: f64::from(scale),
    })
}

/// Resolve the developer dir from `DEVELOPER_DIR` or `xcode-select -p`.
pub fn developer_dir() -> Result<PathBuf, CoreError> {
    if let Some(value) = std::env::var_os("DEVELOPER_DIR")
        && !value.is_empty()
    {
        let path = PathBuf::from(value);
        return validate_developer_dir(path);
    }

    let output = Command::new("/usr/bin/xcode-select")
        .arg("-p")
        .output()
        .map_err(|error| CoreError::DeveloperDir(error.to_string()))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(CoreError::DeveloperDir(format!(
            "xcode-select -p failed: {}",
            stderr.trim()
        )));
    }
    let path = String::from_utf8_lossy(&output.stdout).trim().to_owned();
    if path.is_empty() {
        return Err(CoreError::DeveloperDir(
            "xcode-select -p returned an empty path".into(),
        ));
    }
    validate_developer_dir(PathBuf::from(path))
}

fn validate_developer_dir(path: PathBuf) -> Result<PathBuf, CoreError> {
    if !path.is_dir() {
        return Err(CoreError::DeveloperDir(format!(
            "{} isn't a directory",
            path.display()
        )));
    }
    Ok(path)
}

fn ensure_loaded(developer_dir: &Path) -> Result<(), CoreError> {
    let result = FRAMEWORK.get_or_init(|| load_core_simulator(developer_dir));
    match result {
        Ok(()) => Ok(()),
        Err(message) => Err(CoreError::FrameworkLoad {
            path: "CoreSimulator.framework".into(),
            message: message.clone(),
        }),
    }
}

fn load_core_simulator(developer_dir: &Path) -> Result<(), String> {
    let mut candidates = vec![
        developer_dir.join("Library/PrivateFrameworks/CoreSimulator.framework/CoreSimulator"),
        PathBuf::from("/Library/Developer/PrivateFrameworks/CoreSimulator.framework/CoreSimulator"),
        PathBuf::from(
            "/Applications/Xcode.app/Contents/Developer/Library/PrivateFrameworks/CoreSimulator.framework/CoreSimulator",
        ),
    ];
    candidates.dedup();

    let mut failures = Vec::new();
    for candidate in candidates {
        if !candidate.is_file() {
            failures.push(format!("{} (missing)", candidate.display()));
            continue;
        }
        let Ok(path) = CString::new(candidate.to_string_lossy().as_bytes()) else {
            failures.push(format!("{} (NUL in path)", candidate.display()));
            continue;
        };
        // SAFETY: the path is a NUL-terminated string; RTLD_NOW resolves
        // dependencies and RTLD_LOCAL keeps the private image private.
        let handle = unsafe { libc::dlopen(path.as_ptr(), libc::RTLD_NOW | libc::RTLD_LOCAL) };
        if handle.is_null() {
            let message = unsafe {
                let error = libc::dlerror();
                if error.is_null() {
                    "dlopen failed".to_owned()
                } else {
                    std::ffi::CStr::from_ptr(error)
                        .to_string_lossy()
                        .into_owned()
                }
            };
            failures.push(format!("{} ({message})", candidate.display()));
            continue;
        }
        // Keep the image loaded for the process lifetime. CoreSimulator's
        // Objective-C classes must outlive every retained proxy.
        return Ok(());
    }

    Err(format!(
        "no loadable CoreSimulator.framework (tried {})",
        failures.join(", ")
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn booted_state_accepts_the_string_and_the_legacy_number() {
        let mut info = DeviceInfo {
            udid: "x".into(),
            name: "x".into(),
            state: 3,
            state_string: "Booted".into(),
            device_type_name: "iPhone".into(),
            main_screen_size: Size::new(10.0, 20.0),
            main_screen_scale: 2.0,
        };
        assert!(info.is_booted());
        info.state_string = "Shutdown".into();
        info.state = 1;
        assert!(!info.is_booted());
        info.state = 3;
        assert!(info.is_booted());
    }

    #[test]
    #[ignore = "requires a booted simulator and SIM_UDID"]
    fn probes_a_live_device() {
        let udid = std::env::var("SIM_UDID").expect("SIM_UDID");
        let device = Device::find(&udid).expect("device");
        println!("{:?}", device.info());
        println!("{:?}", device.lookup_digitizer().expect("digitizer port"));
    }
}
