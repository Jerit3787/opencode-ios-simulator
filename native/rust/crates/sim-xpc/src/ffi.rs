//! Raw libxpc and Mach declarations used by the safe wrappers.
//!
//! These are all Apple system symbols. The three `sim2host` functions are
//! exported by libSystem but are not declared in the public SDK headers, so
//! they are resolved with `dlsym` in [`crate::symbols`].

#![allow(non_camel_case_types)]

use std::ffi::{c_char, c_void};

pub type xpc_object_t = *mut c_void;
pub type xpc_connection_t = *mut c_void;
pub type xpc_type_t = *const c_void;
pub type os_block_t = *mut c_void;
pub type dispatch_queue_t = *mut c_void;

unsafe extern "C" {
    pub fn xpc_release(object: xpc_object_t);
    pub fn xpc_retain(object: xpc_object_t) -> xpc_object_t;
    pub fn xpc_get_type(object: xpc_object_t) -> xpc_type_t;
    pub fn xpc_type_get_name(type_: xpc_type_t) -> *const c_char;
    pub fn xpc_copy_description(object: xpc_object_t) -> *mut c_char;

    pub fn xpc_dictionary_create(
        keys: *const xpc_object_t,
        values: *const xpc_object_t,
        count: usize,
    ) -> xpc_object_t;
    pub fn xpc_dictionary_set_value(
        dictionary: xpc_object_t,
        key: *const c_char,
        value: xpc_object_t,
    );
    pub fn xpc_dictionary_set_string(
        dictionary: xpc_object_t,
        key: *const c_char,
        value: *const c_char,
    );
    pub fn xpc_dictionary_set_bool(dictionary: xpc_object_t, key: *const c_char, value: bool);
    pub fn xpc_dictionary_set_uint64(dictionary: xpc_object_t, key: *const c_char, value: u64);
    pub fn xpc_dictionary_set_double(dictionary: xpc_object_t, key: *const c_char, value: f64);

    pub fn xpc_dictionary_get_value(dictionary: xpc_object_t, key: *const c_char) -> xpc_object_t;
    pub fn xpc_dictionary_get_string(dictionary: xpc_object_t, key: *const c_char)
    -> *const c_char;
    pub fn xpc_dictionary_get_bool(dictionary: xpc_object_t, key: *const c_char) -> bool;
    pub fn xpc_dictionary_get_uint64(dictionary: xpc_object_t, key: *const c_char) -> u64;
    pub fn xpc_dictionary_get_double(dictionary: xpc_object_t, key: *const c_char) -> f64;

    pub fn xpc_array_create(objects: *const xpc_object_t, count: usize) -> xpc_object_t;
    pub fn xpc_array_append_value(array: xpc_object_t, value: xpc_object_t);
    pub fn xpc_array_get_count(array: xpc_object_t) -> usize;
    pub fn xpc_array_get_value(array: xpc_object_t, index: usize) -> xpc_object_t;

    pub fn xpc_connection_set_event_handler(connection: xpc_connection_t, handler: os_block_t);
    pub fn xpc_connection_resume(connection: xpc_connection_t);
    pub fn xpc_connection_cancel(connection: xpc_connection_t);
    pub fn xpc_connection_send_message(connection: xpc_connection_t, message: xpc_object_t);
    pub fn xpc_connection_send_message_with_reply(
        connection: xpc_connection_t,
        message: xpc_object_t,
        replyq: dispatch_queue_t,
        handler: os_block_t,
    );
}

// The Mach message header used by the Purple workspace port. It is six
// 32-bit fields on every supported architecture.
#[repr(C)]
#[derive(Debug, Clone, Copy, Default)]
pub struct mach_msg_header_t {
    pub msgh_bits: u32,
    pub msgh_size: u32,
    pub msgh_remote_port: u32,
    pub msgh_local_port: u32,
    pub msgh_voucher_port: u32,
    pub msgh_id: i32,
}

pub const MACH_MSG_TYPE_COPY_SEND: u32 = 19;
pub const MACH_SEND_MSG: u32 = 0x0000_0001;
pub const MACH_SEND_TIMEOUT: u32 = 0x0000_0010;
pub const MACH_MSG_TIMEOUT_NONE: u32 = 0;

unsafe extern "C" {
    pub fn mach_msg(
        msg: *mut mach_msg_header_t,
        option: u32,
        send_size: u32,
        rcv_size: u32,
        rcv_name: u32,
        timeout: u32,
        notify: u32,
    ) -> i32;
    pub fn mach_port_deallocate(task: u32, name: u32) -> i32;
}
