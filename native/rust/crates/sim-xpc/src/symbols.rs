use std::ffi::{CStr, c_void};
use std::sync::OnceLock;

use crate::error::XpcError;
use crate::ffi;

type MachPort = u32;

/// Function pointers exported by libSystem for the simulator's private XPC
/// bridge. They are not declared in the public SDK headers, so they are
/// resolved by name at runtime.
pub struct DtuhidSymbols {
    pub endpoint_create_mach_port: unsafe extern "C" fn(MachPort, u64, u64) -> ffi::xpc_object_t,
    pub connection_create_from_endpoint:
        unsafe extern "C" fn(ffi::xpc_object_t) -> ffi::xpc_connection_t,
    pub connection_enable_sim2host: unsafe extern "C" fn(ffi::xpc_connection_t),
}

static SYMBOLS: OnceLock<DtuhidSymbols> = OnceLock::new();

/// Resolve the three `sim2host` symbols once. Returns a typed error instead of
/// panicking when a future Xcode removes one.
pub fn dtuhid_symbols() -> Result<&'static DtuhidSymbols, XpcError> {
    if let Some(symbols) = SYMBOLS.get() {
        return Ok(symbols);
    }

    // SAFETY: dlopen(RTLD_NOW) only loads the already-present libSystem image.
    let handle = unsafe { libc::dlopen(std::ptr::null(), libc::RTLD_NOW) };
    if handle.is_null() {
        return Err(XpcError::ServiceUnavailable);
    }

    let endpoint_create_mach_port = lookup(
        handle,
        c"xpc_endpoint_create_mach_port_4sim",
        "xpc_endpoint_create_mach_port_4sim",
    )?;
    let connection_create_from_endpoint = lookup(
        handle,
        c"xpc_connection_create_from_endpoint",
        "xpc_connection_create_from_endpoint",
    )?;
    let connection_enable_sim2host = lookup(
        handle,
        c"xpc_connection_enable_sim2host_4sim",
        "xpc_connection_enable_sim2host_4sim",
    )?;

    let symbols = DtuhidSymbols {
        // SAFETY: the symbol has the documented C signature and comes from a
        // system image that stays loaded for the life of the process.
        endpoint_create_mach_port: unsafe {
            std::mem::transmute::<
                *mut c_void,
                unsafe extern "C" fn(MachPort, u64, u64) -> ffi::xpc_object_t,
            >(endpoint_create_mach_port)
        },
        // SAFETY: same as above.
        connection_create_from_endpoint: unsafe {
            std::mem::transmute::<
                *mut c_void,
                unsafe extern "C" fn(ffi::xpc_object_t) -> ffi::xpc_connection_t,
            >(connection_create_from_endpoint)
        },
        // SAFETY: same as above.
        connection_enable_sim2host: unsafe {
            std::mem::transmute::<*mut c_void, unsafe extern "C" fn(ffi::xpc_connection_t)>(
                connection_enable_sim2host,
            )
        },
    };

    // A racing thread may win; both values are identical function pointers.
    let _ = SYMBOLS.set(symbols);
    SYMBOLS.get().ok_or(XpcError::ServiceUnavailable)
}

fn lookup(
    handle: *mut c_void,
    name: &CStr,
    display_name: &'static str,
) -> Result<*mut c_void, XpcError> {
    // SAFETY: handle is a live dlopen handle and name is NUL-terminated.
    unsafe { libc::dlerror() };
    // SAFETY: same as above.
    let symbol = unsafe { libc::dlsym(handle, name.as_ptr()) };
    if symbol.is_null() {
        return Err(XpcError::SymbolMissing(display_name));
    }
    Ok(symbol)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_private_symbols_exist_on_this_macos() {
        let symbols = dtuhid_symbols().expect("the simulator XPC symbols should be exported");
        assert!(!(symbols.endpoint_create_mach_port as usize == 0));
        assert!(!(symbols.connection_create_from_endpoint as usize == 0));
        assert!(!(symbols.connection_enable_sim2host as usize == 0));
    }
}
