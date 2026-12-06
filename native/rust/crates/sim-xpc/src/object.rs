use std::ffi::{CStr, CString, c_char, c_void};
use std::fmt;
use std::marker::PhantomData;
use std::ops::Deref;
use std::ptr::NonNull;

use crate::error::XpcError;
use crate::ffi;

/// An owned XPC object reference (+1 retain count).
///
/// XPC objects are reference counted and immutable after construction, but
/// this wrapper deliberately stays `!Send`/`!Sync`: the simulator transport
/// uses one serial thread for all object and connection work.
pub struct XpcObject {
    ptr: NonNull<c_void>,
    _not_send: PhantomData<*mut ()>,
}

impl XpcObject {
    /// Wrap a +1 reference returned by an XPC constructor.
    ///
    /// # Safety
    ///
    /// `ptr` must be a valid XPC object whose reference is owned by the
    /// caller and not retained anywhere else on behalf of the caller.
    pub unsafe fn from_owned(ptr: ffi::xpc_object_t) -> Option<Self> {
        NonNull::new(ptr).map(|ptr| Self {
            ptr,
            _not_send: PhantomData,
        })
    }

    /// Retain a borrowed (+0) XPC object.
    ///
    /// Returns `None` for a null pointer.
    ///
    /// # Safety
    ///
    /// `ptr` must be null or a live XPC object.
    pub unsafe fn retain(ptr: ffi::xpc_object_t) -> Option<Self> {
        if ptr.is_null() {
            return None;
        }
        // SAFETY: the caller supplied a live XPC object; xpc_retain returns
        // the same object with a +1 reference.
        let retained = unsafe { ffi::xpc_retain(ptr) };
        // SAFETY: retained is a non-null +1 object.
        unsafe { Self::from_owned(retained) }
    }

    pub fn as_ptr(&self) -> ffi::xpc_object_t {
        self.ptr.as_ptr()
    }

    pub fn dictionary() -> XpcDictionary {
        // SAFETY: creating an empty dictionary with no keys or values is valid.
        let ptr = unsafe { ffi::xpc_dictionary_create(std::ptr::null(), std::ptr::null(), 0) };
        XpcDictionary {
            // SAFETY: xpc_dictionary_create returns a +1 object.
            inner: unsafe { Self::from_owned(ptr) }.expect("xpc_dictionary_create returned null"),
        }
    }

    pub fn array() -> XpcArray {
        // SAFETY: creating an empty array with no values is valid.
        let ptr = unsafe { ffi::xpc_array_create(std::ptr::null(), 0) };
        XpcArray {
            // SAFETY: xpc_array_create returns a +1 object.
            inner: unsafe { Self::from_owned(ptr) }.expect("xpc_array_create returned null"),
        }
    }

    pub fn type_name(&self) -> String {
        // SAFETY: self.ptr is a live XPC object and the type name is static.
        let name = unsafe { ffi::xpc_type_get_name(ffi::xpc_get_type(self.as_ptr())) };
        if name.is_null() {
            return "unknown".to_owned();
        }
        // SAFETY: libxpc returns a NUL-terminated static string.
        unsafe { CStr::from_ptr(name) }
            .to_string_lossy()
            .into_owned()
    }

    pub fn is_error(&self) -> bool {
        self.type_name() == "error"
    }

    /// A human-readable description. Used only for error messages.
    pub fn description(&self) -> String {
        // SAFETY: self.ptr is a live XPC object.
        let raw = unsafe { ffi::xpc_copy_description(self.as_ptr()) };
        if raw.is_null() {
            return self.type_name();
        }
        // SAFETY: xpc_copy_description returns a malloc'd NUL-terminated string.
        let text = unsafe { CStr::from_ptr(raw) }
            .to_string_lossy()
            .into_owned();
        // SAFETY: xpc_copy_description allocates with malloc/free.
        unsafe { libc::free(raw.cast()) };
        text
    }

    pub fn get_string(&self, key: &CStr) -> Option<String> {
        // SAFETY: self.ptr is live; libxpc copies no ownership to the caller.
        let value = unsafe { ffi::xpc_dictionary_get_string(self.as_ptr(), key.as_ptr()) };
        if value.is_null() {
            return None;
        }
        // SAFETY: the returned value is a NUL-terminated string owned by the
        // dictionary for at least as long as self.
        Some(
            unsafe { CStr::from_ptr(value) }
                .to_string_lossy()
                .into_owned(),
        )
    }

    pub fn get_bool(&self, key: &CStr) -> Option<bool> {
        let value = unsafe { ffi::xpc_dictionary_get_value(self.as_ptr(), key.as_ptr()) };
        if value.is_null() {
            None
        } else {
            // SAFETY: self.ptr is live and the key exists.
            Some(unsafe { ffi::xpc_dictionary_get_bool(self.as_ptr(), key.as_ptr()) })
        }
    }

    pub fn get_u64(&self, key: &CStr) -> Option<u64> {
        let value = unsafe { ffi::xpc_dictionary_get_value(self.as_ptr(), key.as_ptr()) };
        if value.is_null() {
            None
        } else {
            // SAFETY: self.ptr is live and the key exists.
            Some(unsafe { ffi::xpc_dictionary_get_uint64(self.as_ptr(), key.as_ptr()) })
        }
    }

    pub fn get_f64(&self, key: &CStr) -> Option<f64> {
        let value = unsafe { ffi::xpc_dictionary_get_value(self.as_ptr(), key.as_ptr()) };
        if value.is_null() {
            None
        } else {
            // SAFETY: self.ptr is live and the key exists.
            Some(unsafe { ffi::xpc_dictionary_get_double(self.as_ptr(), key.as_ptr()) })
        }
    }

    pub fn get_dictionary(&self, key: &CStr) -> Option<XpcDictionary> {
        let value = unsafe { ffi::xpc_dictionary_get_value(self.as_ptr(), key.as_ptr()) };
        let retained = unsafe { Self::retain(value) }?;
        if retained.type_name() != "dictionary" {
            return None;
        }
        Some(XpcDictionary { inner: retained })
    }

    pub fn get_array(&self, key: &CStr) -> Option<XpcArray> {
        let value = unsafe { ffi::xpc_dictionary_get_value(self.as_ptr(), key.as_ptr()) };
        let retained = unsafe { Self::retain(value) }?;
        if retained.type_name() != "array" {
            return None;
        }
        Some(XpcArray { inner: retained })
    }
}

impl Drop for XpcObject {
    fn drop(&mut self) {
        // SAFETY: we own exactly one reference.
        unsafe { ffi::xpc_release(self.ptr.as_ptr()) };
    }
}

impl fmt::Debug for XpcObject {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter
            .debug_struct("XpcObject")
            .field("type", &self.type_name())
            .field("description", &self.description())
            .finish()
    }
}

/// An XPC dictionary. Values are copied/retained by libxpc.
#[derive(Debug)]
pub struct XpcDictionary {
    inner: XpcObject,
}

impl XpcDictionary {
    pub fn set_string(&self, key: &CStr, value: &str) -> Result<(), XpcError> {
        let value = CString::new(value).map_err(|_| XpcError::InvalidString)?;
        // SAFETY: self and the key are live; libxpc copies the value.
        unsafe { ffi::xpc_dictionary_set_string(self.as_ptr(), key.as_ptr(), value.as_ptr()) };
        Ok(())
    }

    pub fn set_bool(&self, key: &CStr, value: bool) {
        // SAFETY: self and the key are live.
        unsafe { ffi::xpc_dictionary_set_bool(self.as_ptr(), key.as_ptr(), value) };
    }

    pub fn set_u64(&self, key: &CStr, value: u64) {
        // SAFETY: self and the key are live.
        unsafe { ffi::xpc_dictionary_set_uint64(self.as_ptr(), key.as_ptr(), value) };
    }

    pub fn set_f64(&self, key: &CStr, value: f64) {
        // SAFETY: self and the key are live.
        unsafe { ffi::xpc_dictionary_set_double(self.as_ptr(), key.as_ptr(), value) };
    }

    pub fn set_value(&self, key: &CStr, value: &XpcObject) {
        // SAFETY: both objects are live; libxpc retains the value.
        unsafe { ffi::xpc_dictionary_set_value(self.as_ptr(), key.as_ptr(), value.as_ptr()) };
    }
}

impl Deref for XpcDictionary {
    type Target = XpcObject;

    fn deref(&self) -> &Self::Target {
        &self.inner
    }
}

/// An XPC array. Appending retains the value.
#[derive(Debug)]
pub struct XpcArray {
    inner: XpcObject,
}

impl XpcArray {
    pub fn append(&self, value: &XpcObject) {
        // SAFETY: both objects are live; libxpc retains the value.
        unsafe { ffi::xpc_array_append_value(self.as_ptr(), value.as_ptr()) };
    }

    pub fn count(&self) -> usize {
        // SAFETY: self is live.
        unsafe { ffi::xpc_array_get_count(self.as_ptr()) }
    }

    pub fn get(&self, index: usize) -> Option<XpcObject> {
        // SAFETY: self is live.
        let value = unsafe { ffi::xpc_array_get_value(self.as_ptr(), index) };
        unsafe { XpcObject::retain(value) }
    }
}

impl Deref for XpcArray {
    type Target = XpcObject;

    fn deref(&self) -> &Self::Target {
        &self.inner
    }
}

/// A borrowed XPC object that is only valid for the duration of a callback.
pub(crate) struct BorrowedXpc<'a> {
    ptr: ffi::xpc_object_t,
    _lifetime: PhantomData<&'a XpcObject>,
}

impl<'a> BorrowedXpc<'a> {
    pub(crate) fn new(ptr: ffi::xpc_object_t) -> Self {
        Self {
            ptr,
            _lifetime: PhantomData,
        }
    }

    pub(crate) fn type_name(&self) -> String {
        let name = unsafe { ffi::xpc_type_get_name(ffi::xpc_get_type(self.ptr)) };
        if name.is_null() {
            return "unknown".to_owned();
        }
        unsafe { CStr::from_ptr(name) }
            .to_string_lossy()
            .into_owned()
    }

    pub(crate) fn description(&self) -> String {
        let raw = unsafe { ffi::xpc_copy_description(self.ptr) };
        if raw.is_null() {
            return self.type_name();
        }
        let text = unsafe { CStr::from_ptr(raw) }
            .to_string_lossy()
            .into_owned();
        unsafe { libc::free(raw.cast()) };
        text
    }

    pub(crate) fn retain(&self) -> Option<XpcObject> {
        // SAFETY: the borrowed object is valid for the callback's lifetime.
        unsafe { XpcObject::retain(self.ptr) }
    }
}

/// Return a `CString` for a selector-like key. Kept for tests and callers that
/// build keys dynamically.
pub fn key(value: &str) -> Result<CString, XpcError> {
    CString::new(value).map_err(|_| XpcError::InvalidString)
}

#[allow(dead_code)]
fn _assert_c_char(_: c_char) {}
