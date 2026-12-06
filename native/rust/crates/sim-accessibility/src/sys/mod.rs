//! The macOS-only private-framework bridge.
//!
//! The chain is the one described in `docs/rust/02-accessibility.md` §3:
//! `AXPTranslator` builds a synchronous translator request, our
//! `AXPTranslationTokenDelegateHelper` block forwards it to
//! `SimDevice.sendAccessibilityRequestAsync`, and the guest's tree is walked
//! through `AXPMacPlatformElement`. iOS 27 needs a short-lived XCUIAutomation
//! bootstrap before the tree is populated; the bootstrap is invalidated as soon
//! as it has loaded Accessibility.

use std::ffi::CString;
use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::PathBuf;
use std::ptr::null_mut;
use std::sync::OnceLock;
use std::sync::atomic::{AtomicPtr, Ordering};
use std::sync::mpsc;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use block2::RcBlock;
use objc2::rc::{Retained, autoreleasepool};
use objc2::runtime::{AnyClass, AnyObject, Bool, NSObject};
use objc2::{ClassType, define_class, msg_send, sel};
use objc2_core_foundation::CGRect;
use serde_json::{Value, json};
use sim_core::objc::{error_message, nsstring_to_string};
use sim_core::raw_device::RawDevice;

use crate::display::{DisplayContext, Rect, round2};
use crate::error::AxError;
use crate::model::{AxNode, AxTree, NativeIdentity, attach_children, build_node, finish_actions};
use crate::protocol::ACCESSIBILITY_FEATURES;

const MAX_NODES: usize = 4096;
const MAX_DEPTH: usize = 64;
const REQUEST_TIMEOUT: Duration = Duration::from_secs(5);
const BOOTSTRAP_TIMEOUT: Duration = Duration::from_secs(8);

static DEVICE_PTR: AtomicPtr<AnyObject> = AtomicPtr::new(null_mut());

static AXP_LOADED: OnceLock<Result<(), String>> = OnceLock::new();
static AUTOMATION_LOADED: OnceLock<Result<(), String>> = OnceLock::new();

unsafe extern "C" {
    fn dispatch_get_global_queue(identifier: isize, flags: usize) -> *mut std::ffi::c_void;
}

define_class!(
    #[unsafe(super(NSObject))]
    #[name = "OCSimAccessibilityDelegate"]
    struct AxpDelegateImpl;

    impl AxpDelegateImpl {
        #[unsafe(method(accessibilityTranslationDelegateBridgeCallbackWithToken:))]
        fn bridge_callback(&self, _token: *mut AnyObject) -> *mut AnyObject {
            let block: RcBlock<dyn Fn(*mut AnyObject) -> *mut AnyObject> =
                RcBlock::new(|request: *mut AnyObject| -> *mut AnyObject {
                    unsafe { send_accessibility_request(request) }
                });
            let raw = RcBlock::into_raw(block) as *mut AnyObject;
            // The method name does not start with alloc/new/copy, so the caller
            // treats the returned block as autoreleased. `into_raw` gave us +1;
            // hand that ownership to the surrounding autorelease pool instead of
            // leaking a block on every translation callback.
            unsafe {
                let _: *mut AnyObject = msg_send![&*raw, autorelease];
            }
            raw
        }

        #[unsafe(method(accessibilityTranslationConvertPlatformFrameToSystem:withToken:))]
        fn convert_frame(&self, frame: CGRect, _token: *mut AnyObject) -> CGRect {
            frame
        }

        #[unsafe(method(accessibilityTranslationRootParentWithToken:))]
        fn root_parent(&self, _token: *mut AnyObject) -> *mut AnyObject {
            null_mut()
        }
    }
);

/// Called from the translator's synchronous block. The CoreSimulator API is
/// asynchronous, so a bounded channel wait bridges the two without touching the
/// main queue.
unsafe fn send_accessibility_request(request: *mut AnyObject) -> *mut AnyObject {
    let device = DEVICE_PTR.load(Ordering::SeqCst);
    if device.is_null() || request.is_null() {
        return null_mut();
    }
    let (sender, receiver) = mpsc::channel::<usize>();
    let completion: RcBlock<dyn Fn(*mut AnyObject)> =
        RcBlock::new(move |response: *mut AnyObject| {
            // The completion may run after the bounded wait has already
            // returned. Retain before crossing the channel; if the receiver is
            // gone, release here rather than leaking the response.
            let retained = unsafe { Retained::retain(response) };
            let pointer = retained
                .map(Retained::into_raw)
                .map_or(0, |pointer| pointer as usize);
            if sender.send(pointer).is_err() && pointer != 0 {
                // SAFETY: `pointer` came from Retained::into_raw above.
                drop(unsafe { Retained::from_raw(pointer as *mut AnyObject) });
            }
        });
    let queue = unsafe { dispatch_get_global_queue(0, 0) } as *mut AnyObject;
    let block_ptr = RcBlock::as_ptr(&completion) as *mut AnyObject;
    unsafe {
        let device_ref: &AnyObject = &*device;
        let request_ref: &AnyObject = &*request;
        // AXe routes every non-point request as client type 2. Without this the
        // guest answers in its default (host AppKit) mode, which can omit
        // attributes or return a different projection.
        let request_type: u64 = msg_send![request_ref, requestType];
        if request_type != 6 {
            let _: () = msg_send![request_ref, setClientType: 2_u64];
        }
        let _: () = msg_send![
            device_ref,
            sendAccessibilityRequestAsync: request_ref,
            completionQueue: queue,
            completionHandler: block_ptr
        ];
    }
    match receiver.recv_timeout(REQUEST_TIMEOUT) {
        Ok(0) => empty_response(),
        Ok(pointer) => {
            let response = pointer as *mut AnyObject;
            // Hand the translator a +0 object in the caller's pool, matching
            // the autoreleased return convention of an Objective-C block.
            unsafe {
                let _: *mut AnyObject = msg_send![&*response, autorelease];
            }
            response
        }
        Err(_) => empty_response(),
    }
}

/// AXe returns `AXPTranslatorResponse.emptyResponse` when the bridge times out
/// or the device has no response. Do the same instead of returning nil.
fn empty_response() -> *mut AnyObject {
    let Some(class) = AnyClass::get(c"AXPTranslatorResponse") else {
        return null_mut();
    };
    let response: *mut AnyObject = unsafe { msg_send![class, emptyResponse] };
    if response.is_null() {
        return null_mut();
    }
    let retained = unsafe { Retained::retain(response) };
    let pointer = retained.map(Retained::into_raw).unwrap_or(null_mut());
    if !pointer.is_null() {
        unsafe {
            let _: *mut AnyObject = msg_send![&*pointer, autorelease];
        }
    }
    pointer
}

/// Load AccessibilityPlatformTranslation once. CoreSimulator is loaded by
/// `sim_core::Device::find`.
fn load_axp() -> Result<(), String> {
    AXP_LOADED
        .get_or_init(|| {
            let path = "/System/Library/PrivateFrameworks/AccessibilityPlatformTranslation.framework/AccessibilityPlatformTranslation";
            let Ok(path_c) = CString::new(path) else {
                return Err("the AccessibilityPlatformTranslation path contains NUL".into());
            };
            let handle =
                unsafe { libc::dlopen(path_c.as_ptr(), libc::RTLD_NOW | libc::RTLD_LOCAL) };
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
                return Err(format!("couldn't load {path}: {message}"));
            }
            if AnyClass::get(c"AXPTranslator").is_none() {
                return Err("AXPTranslator isn't available after loading the framework".into());
            }
            Ok(())
        })
        .clone()
}

fn load_automation(developer_dir: &std::path::Path) -> Result<(), String> {
    AUTOMATION_LOADED
        .get_or_init(|| {
            let contents = developer_dir
                .parent()
                .ok_or_else(|| "the developer directory has no parent".to_owned())?;
            for relative in [
                "SharedFrameworks/XCTDaemonControl.framework/XCTDaemonControl",
                "SharedFrameworks/XCUIAutomation.framework/XCUIAutomation",
            ] {
                let path = contents.join(relative);
                let path_text = path.to_string_lossy().into_owned();
                let Ok(path_c) = CString::new(path_text.as_bytes()) else {
                    return Err(format!("{path_text} contains NUL"));
                };
                let handle =
                    unsafe { libc::dlopen(path_c.as_ptr(), libc::RTLD_NOW | libc::RTLD_GLOBAL) };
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
                    return Err(format!("couldn't load {}: {message}", path.display()));
                }
            }
            if AnyClass::get(c"XCUIDeviceRemoteDaemonConnectionProvider").is_none() {
                return Err(
                    "XCUIDeviceRemoteDaemonConnectionProvider isn't available after loading".into(),
                );
            }
            if AnyClass::get(c"XCUIDeviceRemoteAutomationSession").is_none() {
                return Err(
                    "XCUIDeviceRemoteAutomationSession isn't available after loading".into(),
                );
            }
            Ok(())
        })
        .clone()
}

pub struct AxRuntime {
    device: RawDevice,
    translator: Retained<AnyObject>,
    _delegate: Retained<AxpDelegateImpl>,
    display: DisplayContext,
    boot_epoch: Option<f64>,
    bootstrapped: bool,
    settled: bool,
    axp_status: String,
    bootstrap_status: String,
}

impl AxRuntime {
    pub fn open(udid: &str) -> Result<Self, AxError> {
        let device = RawDevice::find(udid)?;
        let info = device.info().clone();
        load_axp().map_err(AxError::framework_unavailable)?;

        let translator_class = AnyClass::get(c"AXPTranslator")
            .ok_or_else(|| AxError::framework_unavailable("AXPTranslator isn't available"))?;
        // SAFETY: the class is loaded and sharedInstance is the documented
        // process-wide translator accessor.
        let translator_ptr: *mut AnyObject = unsafe { msg_send![translator_class, sharedInstance] };
        let translator = unsafe { Retained::retain(translator_ptr) }
            .ok_or_else(|| AxError::framework_unavailable("AXPTranslator.sharedInstance is nil"))?;

        for (selector, name) in [
            (sel!(setBridgeTokenDelegate:), "setBridgeTokenDelegate:"),
            (
                sel!(frontmostApplicationWithDisplayId:bridgeDelegateToken:),
                "frontmostApplicationWithDisplayId:bridgeDelegateToken:",
            ),
            (
                sel!(macPlatformElementFromTranslation:),
                "macPlatformElementFromTranslation:",
            ),
        ] {
            // SAFETY: live translator object.
            let responds: Bool = unsafe { msg_send![&*translator, respondsToSelector: selector] };
            if !responds.as_bool() {
                return Err(AxError::framework_unavailable(format!(
                    "AXPTranslator doesn't respond to {name}"
                )));
            }
        }

        DEVICE_PTR.store(device.pointer(), Ordering::SeqCst);

        // SAFETY: +new returns a +1 NSObject.
        let delegate: Retained<AxpDelegateImpl> =
            unsafe { msg_send![AxpDelegateImpl::class(), new] };
        let delegate_ptr = Retained::as_ptr(&delegate) as *mut AnyObject;
        unsafe {
            let _: () = msg_send![&*translator, setBridgeTokenDelegate: delegate_ptr];
        }

        let boot_id = read_boot_id(&device, &info.udid);
        let boot_epoch = read_boot_epoch(&device);
        let accessibility_loaded = loaded_marker_matches(&info.udid, &boot_id);
        // SimDeviceType reports native pixels; AX frames and tool coordinates
        // are logical points, so divide by the display scale.
        let scale = info.main_screen_scale;
        let display = DisplayContext::new(
            boot_id,
            format!("{}:screen1", info.udid),
            info.main_screen_size.width / scale,
            info.main_screen_size.height / scale,
            scale,
        );

        let bootstrap_status = bootstrap_availability(&device);
        Ok(Self {
            device,
            translator,
            _delegate: delegate,
            display,
            boot_epoch,
            bootstrapped: accessibility_loaded,
            settled: false,
            axp_status: "ok".into(),
            bootstrap_status,
        })
    }

    pub fn display(&self) -> &DisplayContext {
        &self.display
    }

    pub fn device_info(&self) -> &sim_core::DeviceInfo {
        self.device.info()
    }

    pub fn device(&self) -> &sim_core::Device {
        self.device.device()
    }

    pub fn udid(&self) -> &str {
        &self.device.info().udid
    }

    pub fn doctor(&self) -> Value {
        let info = self.device.info();
        json!({
            "udid": info.udid,
            "name": info.name,
            "state": info.state_string,
            "deviceType": info.device_type_name,
            "booted": info.is_booted(),
            "screen": {
                "width": info.main_screen_size.width / info.main_screen_scale,
                "height": info.main_screen_size.height / info.main_screen_scale,
                "pixelWidth": info.main_screen_size.width,
                "pixelHeight": info.main_screen_size.height,
                "scale": info.main_screen_scale,
            },
            "display": &self.display,
            "frameworks": {
                "axp": &self.axp_status,
                "coreSimulator": "ok",
                "bootstrap": &self.bootstrap_status,
            },
            "features": ACCESSIBILITY_FEATURES,
            "protocol": crate::protocol::PROTOCOL_VERSION,
            "bootstrapApplied": self.bootstrapped,
        })
    }

    /// On iOS 27, an accessibility read made in the first seconds after boot
    /// can leave the guest returning "no frontmost application" until reboot
    /// (AXe documents the same SpringBoard transition). Wait once, only when
    /// this boot has no loaded marker yet, before the first guest read. A
    /// device that has been up for longer returns immediately.
    fn wait_for_guest_settle(&mut self) {
        if self.settled {
            return;
        }
        self.settled = true;
        let Some(epoch) = self.boot_epoch else {
            return;
        };
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|duration| duration.as_secs_f64())
            .unwrap_or(0.0);
        let age = now - epoch;
        const MIN_BOOT_AGE: f64 = 15.0;
        if age.is_finite() && (0.0..MIN_BOOT_AGE).contains(&age) {
            std::thread::sleep(Duration::from_secs_f64(MIN_BOOT_AGE - age));
        }
    }

    /// Read the frontmost app's tree. A direct read is tried first; an empty
    /// root triggers the iOS 27 bootstrap. A cold boot can time out creating
    /// the remote automation session or return no frontmost application for a
    /// few seconds after that, so both bootstrap and read are retried inside
    /// one bounded budget instead of failing the first command.
    pub fn capture_tree(&mut self) -> Result<AxTree, AxError> {
        if !self.bootstrapped {
            self.wait_for_guest_settle();
        }
        let first = self.read_tree();
        let usable = matches!(
            &first,
            Ok(tree) if tree.nodes.len() > 1 && !tree.nodes[0].children.is_empty()
        );
        if usable {
            self.record_loaded();
            return first;
        }

        let missing_translation = matches!(
            &first,
            Err(error) if transient_guest_error(error)
        ) || matches!(
            &first,
            Ok(tree) if tree.nodes.len() <= 1 || tree.nodes[0].children.is_empty()
        );
        if !missing_translation {
            return first;
        }

        if !self.bootstrapped {
            // A failed bootstrap creates no session, so retrying is safe. Once
            // a session succeeds, never start another one: doing that while an
            // app is transitioning can crash inside XCUIAutomation.
            let bootstrap_deadline = Instant::now() + Duration::from_secs(24);
            loop {
                match self.bootstrap() {
                    Ok(()) => break,
                    Err(error)
                        if transient_guest_error(&error) && Instant::now() < bootstrap_deadline =>
                    {
                        std::thread::sleep(Duration::from_secs(2));
                    }
                    Err(error) => return Err(error),
                }
            }
        }

        let read_deadline = Instant::now() + Duration::from_secs(8);
        loop {
            let error = match self.read_tree() {
                Ok(tree) if tree.nodes.len() > 1 && !tree.nodes[0].children.is_empty() => {
                    self.record_loaded();
                    return Ok(tree);
                }
                Ok(_) => AxError::tree_unavailable(
                    "The frontmost application still has no accessibility children.",
                ),
                Err(error) => {
                    if !transient_guest_error(&error) {
                        return Err(error);
                    }
                    error
                }
            };
            if Instant::now() >= read_deadline {
                return Err(error);
            }
            std::thread::sleep(Duration::from_millis(500));
        }
    }

    fn record_loaded(&mut self) {
        self.bootstrapped = true;
        self.mark_loaded();
    }

    fn mark_loaded(&self) {
        let path = loaded_marker_path(&self.device.info().udid);
        if let Some(parent) = path.parent() {
            let _ = fs::create_dir_all(parent);
            let _ = fs::set_permissions(parent, fs::Permissions::from_mode(0o700));
        }
        let _ = fs::write(&path, self.display.boot_id.as_bytes());
        let _ = fs::set_permissions(&path, fs::Permissions::from_mode(0o600));
    }

    fn bootstrap(&mut self) -> Result<(), AxError> {
        load_automation(self.device.developer_dir()).map_err(AxError::accessibility_not_ready)?;
        let provider_class = AnyClass::get(c"XCUIDeviceRemoteDaemonConnectionProvider")
            .ok_or_else(|| AxError::accessibility_not_ready("connection provider class missing"))?;
        let session_class = AnyClass::get(c"XCUIDeviceRemoteAutomationSession")
            .ok_or_else(|| AxError::accessibility_not_ready("remote session class missing"))?;

        let deadline = Instant::now() + BOOTSTRAP_TIMEOUT;
        let provider = ax_objc_try(|| {
            // SAFETY: live SimDevice pointer retained by RawDevice.
            let provider_ptr: *mut AnyObject = unsafe {
                msg_send![provider_class, connectionProviderForSimDevice: &*self.device.pointer()]
            };
            unsafe { Retained::retain(provider_ptr) }.ok_or_else(|| {
                AxError::accessibility_not_ready(
                    "XCUIDeviceRemoteDaemonConnectionProvider returned nil",
                )
            })
        })?;

        let (session_pointer, error) = ax_objc_try(|| {
            let (session_sender, session_receiver) = mpsc::channel::<(usize, Option<String>)>();
            let completion: RcBlock<dyn Fn(*mut AnyObject, *mut AnyObject)> =
                RcBlock::new(move |session: *mut AnyObject, error: *mut AnyObject| {
                    // SAFETY: the completion objects are null or live Foundation objects.
                    let message = if error.is_null() {
                        None
                    } else {
                        unsafe { error_message(error) }.into()
                    };
                    // The returned session is autoreleased on the completion's
                    // queue. Retain it there so the pointer stays valid until
                    // this thread takes ownership; release it if the receiver
                    // has already given up.
                    let retained = unsafe { Retained::retain(session) };
                    let pointer = retained
                        .map(Retained::into_raw)
                        .map_or(0, |pointer| pointer as usize);
                    if session_sender.send((pointer, message)).is_err() && pointer != 0 {
                        // SAFETY: `pointer` came from Retained::into_raw above.
                        drop(unsafe { Retained::from_raw(pointer as *mut AnyObject) });
                    }
                });
            let completion_ptr = RcBlock::as_ptr(&completion) as *mut AnyObject;
            unsafe {
                let _: () = msg_send![
                    session_class,
                    requestSessionWithDaemonConnectionProvider: &*provider,
                    completion: completion_ptr
                ];
            }
            let remaining = deadline.saturating_duration_since(Instant::now());
            session_receiver
                .recv_timeout(remaining.max(Duration::from_millis(100)))
                .map_err(|_| {
                    AxError::timeout("timed out creating the simulator remote automation session")
                })
        })?;
        if session_pointer == 0 {
            return Err(AxError::accessibility_not_ready(format!(
                "could not create the simulator remote automation session: {}",
                error.unwrap_or_else(|| "unknown error".into())
            )));
        }
        // SAFETY: the completion handed us the +1 retain it took.
        let session = unsafe { Retained::from_raw(session_pointer as *mut AnyObject) }
            .ok_or_else(|| AxError::accessibility_not_ready("the remote session was nil"))?;

        let result = ax_objc_try(|| {
            let mut enable_error: *mut AnyObject = null_mut();
            let enable_selector = sel!(enableAutomationModeWithError:);
            let responds: Bool =
                unsafe { msg_send![&*session, respondsToSelector: enable_selector] };
            if responds.as_bool() {
                let enabled: Bool = unsafe {
                    msg_send![&*session, enableAutomationModeWithError: &mut enable_error]
                };
                if !enabled.as_bool() {
                    return Err(AxError::accessibility_not_ready(format!(
                        "enableAutomationModeWithError: failed: {}",
                        unsafe { error_message(enable_error) }
                    )));
                }
            }

            let load_selector = sel!(loadAccessibilityWithTimeout:reply:);
            let responds: Bool = unsafe { msg_send![&*session, respondsToSelector: load_selector] };
            if !responds.as_bool() {
                return Err(AxError::accessibility_not_ready(
                    "the remote session cannot load Accessibility",
                ));
            }
            let remaining = deadline
                .saturating_duration_since(Instant::now())
                .as_secs_f64()
                .max(0.1);
            let (load_sender, load_receiver) = mpsc::channel::<(bool, Option<String>)>();
            let reply: RcBlock<dyn Fn(Bool, *mut AnyObject)> =
                RcBlock::new(move |loaded: Bool, error: *mut AnyObject| {
                    // SAFETY: error is null or a live NSError.
                    let message = if error.is_null() {
                        None
                    } else {
                        unsafe { error_message(error) }.into()
                    };
                    let _ = load_sender.send((loaded.as_bool(), message));
                });
            let reply_ptr = RcBlock::as_ptr(&reply) as *mut AnyObject;
            unsafe {
                let _: () = msg_send![
                    &*session,
                    loadAccessibilityWithTimeout: remaining,
                    reply: reply_ptr
                ];
            }
            let remaining = deadline.saturating_duration_since(Instant::now());
            let (loaded, load_error) = load_receiver
                .recv_timeout(remaining.max(Duration::from_millis(100)))
                .map_err(|_| AxError::timeout("timed out loading simulator Accessibility"))?;
            if !loaded {
                return Err(AxError::accessibility_not_ready(format!(
                    "the simulator rejected the Accessibility load: {}",
                    load_error.unwrap_or_else(|| "unknown error".into())
                )));
            }
            Ok(())
        });

        // The guest keeps Accessibility loaded after the short-lived session
        // ends; this matches AXe and avoids an automation session per read.
        // Invalidation is best-effort and must not mask the original failure.
        let _ = ax_objc_try(|| {
            unsafe {
                let _: () = msg_send![&*session, invalidate];
            }
            Ok(())
        });
        drop(session);
        result?;
        self.bootstrapped = true;
        Ok(())
    }

    fn read_tree(&mut self) -> Result<AxTree, AxError> {
        autoreleasepool(|_| {
            ax_objc_try(|| {
                let token = self.translation_token()?;
                let app: *mut AnyObject = unsafe {
                    msg_send![
                        &*self.translator,
                        frontmostApplicationWithDisplayId: 1_u32,
                        bridgeDelegateToken: &*token
                    ]
                };
                if app.is_null() {
                    return Err(AxError::observation_failed(
                        "AXPTranslator didn't return a frontmost application",
                    ));
                }
                let pid: i32 = unsafe { msg_send![&*app, pid] };
                let element: *mut AnyObject = unsafe {
                    msg_send![&*self.translator, macPlatformElementFromTranslation: &*app]
                };
                if element.is_null() {
                    return Err(AxError::tree_unavailable(
                        "AXPMacPlatformElement returned nil for the frontmost application",
                    ));
                }
                let mut nodes = Vec::new();
                let mut truncated = false;
                let element_ref: &AnyObject = unsafe { &*element };
                let root = read_node(element_ref, None, 0, pid, &mut nodes, &mut truncated)?;
                attach_children(&mut nodes);
                finish_actions(&mut nodes);
                let tree = AxTree {
                    nodes,
                    root,
                    pid,
                    truncated,
                };
                if tree.nodes.is_empty() {
                    return Err(AxError::tree_unavailable(
                        "the frontmost application has an empty accessibility tree",
                    ));
                }
                Ok(tree)
            })
        })
    }

    fn translation_token(&self) -> Result<Retained<AnyObject>, AxError> {
        // SAFETY: RawDevice owns the retained SimDevice for this runtime's life.
        let device = unsafe { &*self.device.pointer() };
        let token_selector = sel!(accessibilityPlatformTranslationToken);
        let responds: Bool = unsafe { msg_send![device, respondsToSelector: token_selector] };
        if !responds.as_bool() {
            return Err(AxError::framework_unavailable(
                "SimDevice doesn't expose accessibilityPlatformTranslationToken",
            ));
        }
        let token: *mut AnyObject =
            unsafe { msg_send![device, accessibilityPlatformTranslationToken] };
        unsafe { Retained::retain(token) }
            .ok_or_else(|| AxError::framework_unavailable("the device translation token is nil"))
    }
}

impl Drop for AxRuntime {
    fn drop(&mut self) {
        // The bridge callback reads this global. Clear it while the retained
        // device is still alive so a late callback cannot dereference a freed
        // `SimDevice`. Only clear our own pointer if another runtime hasn't
        // replaced it.
        let _ = DEVICE_PTR.compare_exchange(
            self.device.pointer(),
            null_mut(),
            Ordering::SeqCst,
            Ordering::SeqCst,
        );
    }
}

fn transient_guest_error(error: &AxError) -> bool {
    matches!(
        error.code.as_str(),
        "observationFailed" | "treeUnavailable" | "accessibilityNotReady" | "timeout"
    )
}

/// Catch an Objective-C exception without unwinding through the callback.
fn ax_objc_try<T>(body: impl FnOnce() -> Result<T, AxError>) -> Result<T, AxError> {
    match objc2::exception::catch(std::panic::AssertUnwindSafe(body)) {
        Ok(result) => result,
        Err(exception) => Err(AxError::internal(format!(
            "an Objective-C exception crossed the AX bridge: {exception:?}"
        ))),
    }
}

fn read_boot_id(device: &RawDevice, udid: &str) -> String {
    match read_boot_epoch(device) {
        Some(seconds) => format!("{udid}:{seconds:.0}"),
        None => format!("{udid}:boot"),
    }
}

fn read_boot_epoch(device: &RawDevice) -> Option<f64> {
    // SAFETY: RawDevice owns the retained SimDevice.
    let device = unsafe { &*device.pointer() };
    let selector = sel!(lastBootedAt);
    let responds: Bool = unsafe { msg_send![device, respondsToSelector: selector] };
    if !responds.as_bool() {
        return None;
    }
    let date: *mut AnyObject = unsafe { msg_send![device, lastBootedAt] };
    if date.is_null() {
        return None;
    }
    let seconds: f64 = unsafe { msg_send![&*date, timeIntervalSince1970] };
    (seconds.is_finite() && seconds > 0.0).then_some(seconds)
}

fn loaded_marker_path(udid: &str) -> PathBuf {
    let uid = unsafe { libc::geteuid() };
    std::env::temp_dir()
        .join("opencode-ios-sim")
        .join(format!("ax-{uid}"))
        .join(format!("{}-loaded", crate::model::fnv1a_hex(udid)))
}

fn loaded_marker_matches(udid: &str, boot_id: &str) -> bool {
    fs::read_to_string(loaded_marker_path(udid))
        .map(|value| value.trim() == boot_id)
        .unwrap_or(false)
}

fn bootstrap_availability(device: &RawDevice) -> String {
    let Some(contents) = device.developer_dir().parent() else {
        return "unavailable".into();
    };
    let daemon = contents.join("SharedFrameworks/XCTDaemonControl.framework/XCTDaemonControl");
    let automation = contents.join("SharedFrameworks/XCUIAutomation.framework/XCUIAutomation");
    if daemon.is_file() && automation.is_file() {
        "available".into()
    } else {
        "unavailable".into()
    }
}

fn read_node(
    element: &AnyObject,
    parent: Option<usize>,
    depth: usize,
    root_pid: i32,
    nodes: &mut Vec<AxNode>,
    truncated: &mut bool,
) -> Result<usize, AxError> {
    if nodes.len() >= MAX_NODES {
        *truncated = true;
        return Err(AxError::response_too_large(format!(
            "the accessibility tree exceeds {MAX_NODES} nodes"
        )));
    }

    let role_raw =
        string_attribute(element, StringAttr::Role).unwrap_or_else(|| "AXUnknown".into());
    let label = string_attribute(element, StringAttr::Label)
        .or_else(|| string_attribute(element, StringAttr::Title));
    let value = value_attribute(element);
    let identifier = string_attribute(element, StringAttr::Identifier);
    let title = string_attribute(element, StringAttr::Title);
    let help = string_attribute(element, StringAttr::Help);
    let subrole = string_attribute(element, StringAttr::Subrole);
    let role_description = string_attribute(element, StringAttr::RoleDescription);
    let frame = frame_attribute(element);
    let (pid, native) = native_identity(element).unwrap_or((root_pid, None));
    let enabled = bool_attribute(element, BoolAttr::Enabled).unwrap_or(true);
    let focused = bool_attribute(element, BoolAttr::Focused).unwrap_or(false);
    let hidden = bool_attribute(element, BoolAttr::Hidden).unwrap_or(false);
    let mut custom_actions = custom_action_names(element);
    custom_actions.truncate(64);

    let index = nodes.len();
    nodes.push(build_node(
        role_raw,
        label,
        value,
        identifier,
        title,
        help,
        subrole,
        role_description,
        frame,
        enabled,
        focused,
        hidden,
        pid,
        native,
        custom_actions,
    ));
    nodes[index].parent = parent;
    nodes[index].depth = depth;

    if depth >= MAX_DEPTH {
        *truncated = true;
        return Ok(index);
    }

    let children = children_of(element);
    for child in children {
        if nodes.len() >= MAX_NODES {
            *truncated = true;
            break;
        }
        let _child_index = read_node(&child, Some(index), depth + 1, root_pid, nodes, truncated)?;
    }

    Ok(index)
}

#[derive(Clone, Copy)]
enum StringAttr {
    Role,
    Label,
    Title,
    Identifier,
    Help,
    Subrole,
    RoleDescription,
}

fn string_attribute(element: &AnyObject, attribute: StringAttr) -> Option<String> {
    let value: *mut AnyObject = match attribute {
        StringAttr::Role => unsafe { msg_send![element, accessibilityRole] },
        StringAttr::Label => unsafe { msg_send![element, accessibilityLabel] },
        StringAttr::Title => unsafe { msg_send![element, accessibilityTitle] },
        StringAttr::Identifier => unsafe { msg_send![element, accessibilityIdentifier] },
        StringAttr::Help => unsafe { msg_send![element, accessibilityHelp] },
        StringAttr::Subrole => unsafe { msg_send![element, accessibilitySubrole] },
        StringAttr::RoleDescription => unsafe { msg_send![element, accessibilityRoleDescription] },
    };
    unsafe { nsstring_to_string(value) }.filter(|text| !text.is_empty())
}

fn value_attribute(element: &AnyObject) -> Option<String> {
    let selector = sel!(accessibilityValue);
    let responds: Bool = unsafe { msg_send![element, respondsToSelector: selector] };
    if !responds.as_bool() {
        return None;
    }
    let value: *mut AnyObject = unsafe { msg_send![element, accessibilityValue] };
    if value.is_null() {
        return None;
    }
    let is_string: Bool = unsafe { msg_send![&*value, respondsToSelector: sel!(UTF8String)] };
    if is_string.as_bool() {
        return unsafe { nsstring_to_string(value) }.map(truncate_text);
    }
    let description: *mut AnyObject = unsafe { msg_send![&*value, description] };
    unsafe { nsstring_to_string(description) }.map(truncate_text)
}

fn truncate_text(text: String) -> String {
    if text.len() <= 64 * 1024 {
        text
    } else {
        let mut end = 64 * 1024;
        while !text.is_char_boundary(end) {
            end -= 1;
        }
        text[..end].to_owned()
    }
}

fn frame_attribute(element: &AnyObject) -> Rect {
    let selector = sel!(accessibilityFrame);
    let responds: Bool = unsafe { msg_send![element, respondsToSelector: selector] };
    if !responds.as_bool() {
        return Rect::new(0.0, 0.0, 0.0, 0.0);
    }
    let frame: CGRect = unsafe { msg_send![element, accessibilityFrame] };
    Rect::new(
        round2(frame.origin.x),
        round2(frame.origin.y),
        round2(frame.size.width),
        round2(frame.size.height),
    )
}

#[derive(Clone, Copy)]
enum BoolAttr {
    Enabled,
    Focused,
    Hidden,
}

fn bool_attribute(element: &AnyObject, attribute: BoolAttr) -> Option<bool> {
    let value: Bool = match attribute {
        BoolAttr::Enabled => unsafe { msg_send![element, isAccessibilityEnabled] },
        BoolAttr::Focused => unsafe { msg_send![element, isAccessibilityFocused] },
        BoolAttr::Hidden => unsafe { msg_send![element, isAccessibilityHidden] },
    };
    Some(value.as_bool())
}

fn native_identity(element: &AnyObject) -> Option<(i32, Option<NativeIdentity>)> {
    let selector = sel!(translation);
    let responds: Bool = unsafe { msg_send![element, respondsToSelector: selector] };
    if !responds.as_bool() {
        return None;
    }
    let translation: *mut AnyObject = unsafe { msg_send![element, translation] };
    if translation.is_null() {
        return None;
    }
    let pid: i32 = unsafe { msg_send![&*translation, pid] };
    let object_id: u64 = unsafe { msg_send![&*translation, objectID] };
    let native = (pid > 0 && object_id > 0).then_some(NativeIdentity { pid, object_id });
    Some((pid, native))
}

fn children_of(element: &AnyObject) -> Vec<Retained<AnyObject>> {
    let selector = sel!(accessibilityChildren);
    let responds: Bool = unsafe { msg_send![element, respondsToSelector: selector] };
    if !responds.as_bool() {
        return Vec::new();
    }
    let array: *mut AnyObject = unsafe { msg_send![element, accessibilityChildren] };
    if array.is_null() {
        return Vec::new();
    }
    let count: usize = unsafe { msg_send![&*array, count] };
    let mut children = Vec::with_capacity(count.min(MAX_NODES));
    for index in 0..count {
        let child: *mut AnyObject = unsafe { msg_send![&*array, objectAtIndex: index] };
        if let Some(child) = unsafe { Retained::retain(child) } {
            children.push(child);
        }
    }
    children
}

fn custom_action_names(element: &AnyObject) -> Vec<String> {
    let selector = sel!(accessibilityCustomActions);
    let responds: Bool = unsafe { msg_send![element, respondsToSelector: selector] };
    if !responds.as_bool() {
        return Vec::new();
    }
    let array: *mut AnyObject = unsafe { msg_send![element, accessibilityCustomActions] };
    if array.is_null() {
        return Vec::new();
    }
    let count: usize = unsafe { msg_send![&*array, count] };
    let mut names = Vec::new();
    for index in 0..count {
        let action: *mut AnyObject = unsafe { msg_send![&*array, objectAtIndex: index] };
        if action.is_null() {
            continue;
        }
        let name: *mut AnyObject = unsafe { msg_send![&*action, name] };
        if let Some(name) = unsafe { nsstring_to_string(name) }
            && !name.is_empty()
        {
            names.push(name);
        }
    }
    names
}

/// Adapter from the private-framework runtime to the action layer's capture
/// source.
pub struct RuntimeSource {
    runtime: AxRuntime,
}

impl RuntimeSource {
    pub fn new(runtime: AxRuntime) -> Self {
        Self { runtime }
    }

    pub fn runtime(&self) -> &AxRuntime {
        &self.runtime
    }

    pub fn runtime_mut(&mut self) -> &mut AxRuntime {
        &mut self.runtime
    }
}

impl crate::actions::CaptureSource for RuntimeSource {
    fn capture(&mut self) -> Result<(AxTree, DisplayContext), AxError> {
        let tree = self.runtime.capture_tree()?;
        let display = self.runtime.display().clone();
        Ok((tree, display))
    }
}
