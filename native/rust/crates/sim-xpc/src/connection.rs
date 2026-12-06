use std::ffi::c_void;
use std::marker::PhantomData;
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::ptr::NonNull;
use std::sync::mpsc::{RecvTimeoutError, sync_channel};
use std::time::Duration;

use block2::RcBlock;

use crate::error::XpcError;
use crate::ffi;
use crate::object::{BorrowedXpc, XpcObject};
use crate::symbols::dtuhid_symbols;

/// An event delivered on a connection's event handler.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct XpcEvent {
    pub type_name: String,
    pub description: String,
    pub is_error: bool,
}

/// An owned XPC connection. The connection is cancelled on drop.
pub struct XpcConnection {
    ptr: NonNull<c_void>,
    _not_send: PhantomData<*mut ()>,
}

impl XpcConnection {
    /// Create an endpoint for a Mach send right.
    pub fn endpoint_from_mach_port(port: u32) -> Result<XpcObject, XpcError> {
        let symbols = dtuhid_symbols()?;
        // SAFETY: port is a live send right; the two trailing arguments are
        // zero in every observed caller.
        let ptr = unsafe { (symbols.endpoint_create_mach_port)(port, 0, 0) };
        // SAFETY: the constructor returns a +1 object.
        unsafe { XpcObject::from_owned(ptr) }.ok_or(XpcError::EndpointCreationFailed)
    }

    pub fn from_endpoint(endpoint: &XpcObject) -> Result<Self, XpcError> {
        let symbols = dtuhid_symbols()?;
        // SAFETY: endpoint is a live endpoint object.
        let ptr = unsafe { (symbols.connection_create_from_endpoint)(endpoint.as_ptr()) };
        let ptr = NonNull::new(ptr).ok_or(XpcError::ConnectionCreationFailed)?;
        Ok(Self {
            ptr,
            _not_send: PhantomData,
        })
    }

    /// Required for dtuhidd to see the payload rather than only the peer.
    pub fn enable_sim2host(&self) {
        if let Ok(symbols) = dtuhid_symbols() {
            // SAFETY: self.ptr is a live connection.
            unsafe { (symbols.connection_enable_sim2host)(self.ptr.as_ptr()) };
        }
    }

    /// Install the connection's event handler. The handler runs on an XPC
    /// private queue; it must not touch any non-thread-safe Rust state.
    pub fn set_event_handler<F>(&self, handler: F)
    where
        F: Fn(XpcEvent) + Send + 'static,
    {
        let block = RcBlock::new(move |event: *mut c_void| {
            // Never let a panic cross the extern "C" block boundary.
            let _ = catch_unwind(AssertUnwindSafe(|| {
                if event.is_null() {
                    return;
                }
                let borrowed = BorrowedXpc::new(event);
                let type_name = borrowed.type_name();
                let description = borrowed.description();
                handler(XpcEvent {
                    is_error: type_name == "error",
                    type_name,
                    description,
                });
            }));
        });
        // SAFETY: self.ptr is live; libxpc copies the block.
        unsafe {
            ffi::xpc_connection_set_event_handler(
                self.ptr.as_ptr(),
                RcBlock::as_ptr(&block).cast(),
            );
        }
    }

    pub fn resume(&self) {
        // SAFETY: self.ptr is live.
        unsafe { ffi::xpc_connection_resume(self.ptr.as_ptr()) };
    }

    pub fn cancel(&self) {
        // SAFETY: self.ptr is live. Cancelling twice is harmless.
        unsafe { ffi::xpc_connection_cancel(self.ptr.as_ptr()) };
    }

    pub fn send(&self, message: &XpcObject) {
        // SAFETY: both handles are live.
        unsafe { ffi::xpc_connection_send_message(self.ptr.as_ptr(), message.as_ptr()) };
    }

    /// Send a message and wait for one reply.
    ///
    /// The reply handler runs on an XPC queue and hands back only a retained
    /// address, so no non-Send object crosses the callback boundary.
    pub fn send_with_reply(
        &self,
        message: &XpcObject,
        timeout: Duration,
    ) -> Result<XpcObject, XpcError> {
        let (sender, receiver) = sync_channel::<Result<usize, String>>(1);
        let block = RcBlock::new(move |reply: *mut c_void| {
            let _ = catch_unwind(AssertUnwindSafe(|| {
                if reply.is_null() {
                    let _ = sender.send(Err("the simulator returned a null reply".to_owned()));
                    return;
                }
                let borrowed = BorrowedXpc::new(reply);
                if borrowed.type_name() == "error" {
                    let _ = sender.send(Err(borrowed.description()));
                    return;
                }
                match borrowed.retain() {
                    Some(object) => {
                        let address = object.as_ptr() as usize;
                        std::mem::forget(object);
                        if sender.send(Ok(address)).is_err() {
                            // The caller timed out and dropped the receiver.
                            // Reclaim the retained reply instead of leaking it.
                            // SAFETY: the address came from a +1 XPC object.
                            unsafe { ffi::xpc_release(address as ffi::xpc_object_t) };
                        }
                    }
                    None => {
                        let _ = sender.send(Err("couldn't retain the simulator reply".to_owned()));
                    }
                }
            }));
        });

        // SAFETY: self.ptr and message are live; libxpc copies the block and
        // owns the message for the duration of the send.
        unsafe {
            ffi::xpc_connection_send_message_with_reply(
                self.ptr.as_ptr(),
                message.as_ptr(),
                std::ptr::null_mut(),
                RcBlock::as_ptr(&block).cast(),
            );
        }

        match receiver.recv_timeout(timeout) {
            Ok(Ok(address)) => {
                // SAFETY: the reply block transferred one retained reference.
                unsafe { XpcObject::from_owned(address as *mut c_void) }
                    .ok_or(XpcError::ServiceUnavailable)
            }
            Ok(Err(message)) => Err(XpcError::Remote(message)),
            Err(RecvTimeoutError::Timeout) => Err(XpcError::Timeout),
            Err(RecvTimeoutError::Disconnected) => Err(XpcError::ServiceUnavailable),
        }
    }
}

impl Drop for XpcConnection {
    fn drop(&mut self) {
        // SAFETY: we own one +1 reference from the connection constructor.
        // Cancelling first stops callbacks; releasing then balances the
        // create call. `xpc_connection_cancel` does not release the object.
        unsafe {
            ffi::xpc_connection_cancel(self.ptr.as_ptr());
            ffi::xpc_release(self.ptr.as_ptr());
        }
    }
}

impl std::fmt::Debug for XpcConnection {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter
            .debug_struct("XpcConnection")
            .field("ptr", &self.ptr)
            .finish()
    }
}
