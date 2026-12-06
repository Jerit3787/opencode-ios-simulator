use std::ffi::{CStr, CString, c_char};
use std::panic::AssertUnwindSafe;

use objc2::exception;
use objc2::msg_send;
use objc2::rc::Retained;
use objc2::runtime::{AnyClass, AnyObject};

use crate::error::CoreError;

/// Run a closure that may call into private Objective-C objects.
///
/// Any Objective-C exception is converted into a typed error so it can never
/// unwind through an `extern "C"` callback or abort the helper.
pub fn objc_try<T>(body: impl FnOnce() -> Result<T, CoreError>) -> Result<T, CoreError> {
    match exception::catch(AssertUnwindSafe(body)) {
        Ok(result) => result,
        Err(exception) => Err(CoreError::ObjcException(exception_message(exception))),
    }
}

fn exception_message(exception: Option<Retained<exception::Exception>>) -> String {
    let Some(exception) = exception else {
        return "an unknown Objective-C exception was thrown".to_owned();
    };
    let object: &AnyObject = &exception;
    // Description itself is an Objective-C call; keep a failure here from
    // escaping.
    if let Ok(Some(description)) = exception::catch(AssertUnwindSafe(|| unsafe {
        let value: *mut AnyObject = msg_send![object, description];
        nsstring_to_string(value)
    })) {
        return description;
    }
    "an Objective-C exception was thrown".to_owned()
}

/// Build an autoreleased `NSString`. The returned object is retained so it can
/// safely outlive the surrounding autorelease pool.
pub fn nsstring(value: &str) -> Result<Retained<AnyObject>, CoreError> {
    let class = AnyClass::get(c"NSString")
        .ok_or_else(|| CoreError::CoreSimulator("NSString isn't available".into()))?;
    let value = CString::new(value)
        .map_err(|_| CoreError::CoreSimulator("a string contained a NUL byte".into()))?;
    // SAFETY: the class is Foundation's NSString and the C string is valid.
    let object: *mut AnyObject = unsafe { msg_send![class, stringWithUTF8String: value.as_ptr()] };
    // SAFETY: stringWithUTF8String: returns a +0 autoreleased object; retain it
    // before the pool drains.
    unsafe { Retained::retain(object) }
        .ok_or_else(|| CoreError::CoreSimulator("couldn't create an NSString".into()))
}

/// Read an `NSString` as Rust text. Only call this while the surrounding
/// autorelease pool and Objective-C exception guard are alive.
///
/// # Safety
///
/// `value` must be null or a live `NSString`/`NSAttributedString`-like object
/// that responds to `UTF8String`.
pub unsafe fn nsstring_to_string(value: *mut AnyObject) -> Option<String> {
    if value.is_null() {
        return None;
    }
    // SAFETY: the caller guarantees a live string object.
    let utf8: *const c_char = unsafe { msg_send![&*value, UTF8String] };
    if utf8.is_null() {
        return None;
    }
    // SAFETY: UTF8String returns a NUL-terminated string valid for the
    // lifetime of the NSString.
    Some(
        unsafe { CStr::from_ptr(utf8) }
            .to_string_lossy()
            .into_owned(),
    )
}

/// Turn an `NSError *` into a readable message. Must be called inside
/// [`objc_try`].
///
/// # Safety
///
/// `error` must be null or a live `NSError`.
pub unsafe fn error_message(error: *mut AnyObject) -> String {
    if error.is_null() {
        return "CoreSimulator returned an error".to_owned();
    }
    // SAFETY: the caller guarantees a live NSError.
    let description: *mut AnyObject = unsafe { msg_send![&*error, localizedDescription] };
    if let Some(message) = unsafe { nsstring_to_string(description) }
        && !message.is_empty()
    {
        return message;
    }
    // SAFETY: same as above.
    let description: *mut AnyObject = unsafe { msg_send![&*error, description] };
    unsafe { nsstring_to_string(description) }
        .unwrap_or_else(|| "CoreSimulator returned an error".to_owned())
}

/// Check that an instance responds to a selector before calling it, so an
/// optional private API produces a typed error instead of an
/// `NSUnknownKeyException`.
pub fn require_selector(
    object: &AnyObject,
    sel: objc2::runtime::Sel,
    name: &str,
) -> Result<(), CoreError> {
    // SAFETY: the receiver is a live NSObject and the selector is valid.
    let responds: objc2::runtime::Bool = unsafe { msg_send![object, respondsToSelector: sel] };
    if responds.as_bool() {
        Ok(())
    } else {
        Err(CoreError::MissingSelector(name.to_owned()))
    }
}
