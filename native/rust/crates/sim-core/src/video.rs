//! VideoToolbox H.264 encoding for an IOSurface-backed simulator display.
//!
//! Capture is deliberately simple: wrap the display's IOSurface in a
//! `CVPixelBuffer`, scale/convert BGRA to NV12 with a
//! `VTPixelTransferSession`, and encode with a low-latency
//! `VTCompressionSession`. The output callback converts AVCC samples to
//! Annex-B NALs and hands each NAL to the caller through a bounded channel.
//! That channel is the backpressure point for a slow stdout consumer.

use std::ffi::c_void;
use std::io;
use std::ptr::{null, null_mut};
use std::slice;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::{SyncSender, TrySendError};
use std::sync::{Arc, Mutex};

use thiserror::Error;

use crate::display::{PIXEL_FORMAT_BGRA, SurfaceRef};

/// Annex-B start code used for every emitted NAL.
pub const ANNEX_B_START_CODE: [u8; 4] = [0, 0, 0, 1];
/// `kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange`.
pub const PIXEL_FORMAT_NV12_VIDEO_RANGE: u32 = u32::from_be_bytes(*b"420v");
/// `kCMVideoCodecType_H264`.
const CODEC_TYPE_H264: u32 = u32::from_be_bytes(*b"avc1");
const NO_ERR: i32 = 0;
const KCF_NUMBER_SINT64_TYPE: isize = 4;
const KIOSURFACE_LOCK_READ_ONLY: u32 = 1;

type CFAllocatorRef = *const c_void;
type CFStringRef = *const c_void;
type CFNumberRef = *const c_void;
type CFDictionaryRef = *const c_void;
type CFTypeRef = *const c_void;
type CFBooleanRef = *const c_void;
type IOSurfaceRef = *mut c_void;
type CVPixelBufferRef = *mut c_void;
type CVPixelBufferPoolRef = *mut c_void;
type CMSampleBufferRef = *mut c_void;
type CMFormatDescriptionRef = *mut c_void;
type CMBlockBufferRef = *mut c_void;
type VTCompressionSessionRef = *mut c_void;
type VTPixelTransferSessionRef = *mut c_void;
type VTCompressionOutputCallback = unsafe extern "C" fn(
    output_callback_ref_con: *mut c_void,
    source_frame_ref_con: *mut c_void,
    status: i32,
    info_flags: u32,
    sample_buffer: CMSampleBufferRef,
);

/// `CMTime` from CoreMedia. The field order and widths are part of the ABI.
#[repr(C)]
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct CMTime {
    pub value: i64,
    pub timescale: i32,
    pub flags: u32,
    pub epoch: i64,
}

impl CMTime {
    pub const fn new(value: i64, timescale: i32) -> Self {
        Self {
            value,
            timescale,
            flags: 1, // kCMTimeFlags_Valid
            epoch: 0,
        }
    }

    pub const fn invalid() -> Self {
        Self {
            value: 0,
            timescale: 0,
            flags: 0,
            epoch: 0,
        }
    }
}

#[repr(C, align(8))]
struct DictionaryCallbacks([u8; 64]);

#[link(name = "CoreFoundation", kind = "framework")]
unsafe extern "C" {
    static kCFAllocatorDefault: CFAllocatorRef;
    static kCFBooleanTrue: CFBooleanRef;
    static kCFBooleanFalse: CFBooleanRef;
    static kCFTypeDictionaryKeyCallBacks: DictionaryCallbacks;
    static kCFTypeDictionaryValueCallBacks: DictionaryCallbacks;

    fn CFRelease(value: CFTypeRef);
    fn CFNumberCreate(
        allocator: CFAllocatorRef,
        number_type: isize,
        value: *const c_void,
    ) -> CFNumberRef;
    fn CFDictionaryCreate(
        allocator: CFAllocatorRef,
        keys: *const CFTypeRef,
        values: *const CFTypeRef,
        count: isize,
        key_callbacks: *const DictionaryCallbacks,
        value_callbacks: *const DictionaryCallbacks,
    ) -> CFDictionaryRef;
    fn CFBooleanGetValue(value: CFBooleanRef) -> u8;
    fn CFGetTypeID(value: CFTypeRef) -> usize;
    fn CFBooleanGetTypeID() -> usize;
}

#[link(name = "CoreVideo", kind = "framework")]
unsafe extern "C" {
    static kCVPixelBufferWidthKey: CFStringRef;
    static kCVPixelBufferHeightKey: CFStringRef;
    static kCVPixelBufferPixelFormatTypeKey: CFStringRef;
    static kCVPixelBufferIOSurfacePropertiesKey: CFStringRef;
    static kCVPixelBufferPoolMinimumBufferCountKey: CFStringRef;

    fn CVPixelBufferCreateWithIOSurface(
        allocator: CFAllocatorRef,
        surface: IOSurfaceRef,
        attributes: CFDictionaryRef,
        pixel_buffer_out: *mut CVPixelBufferRef,
    ) -> i32;
    fn CVPixelBufferPoolCreate(
        allocator: CFAllocatorRef,
        pool_attributes: CFDictionaryRef,
        pixel_buffer_attributes: CFDictionaryRef,
        pool_out: *mut CVPixelBufferPoolRef,
    ) -> i32;
    fn CVPixelBufferPoolCreatePixelBuffer(
        allocator: CFAllocatorRef,
        pool: CVPixelBufferPoolRef,
        pixel_buffer_out: *mut CVPixelBufferRef,
    ) -> i32;
    fn CVPixelBufferRelease(pixel_buffer: CVPixelBufferRef);
    fn CVPixelBufferPoolRelease(pool: CVPixelBufferPoolRef);
}

#[link(name = "CoreMedia", kind = "framework")]
unsafe extern "C" {
    fn CMSampleBufferGetFormatDescription(
        sample_buffer: CMSampleBufferRef,
    ) -> CMFormatDescriptionRef;
    fn CMSampleBufferGetDataBuffer(sample_buffer: CMSampleBufferRef) -> CMBlockBufferRef;
    fn CMBlockBufferGetDataLength(block: CMBlockBufferRef) -> usize;
    fn CMBlockBufferCopyDataBytes(
        block: CMBlockBufferRef,
        offset: usize,
        length: usize,
        destination: *mut c_void,
    ) -> i32;
    fn CMVideoFormatDescriptionGetH264ParameterSetAtIndex(
        description: CMFormatDescriptionRef,
        parameter_set_index: usize,
        parameter_set_pointer_out: *mut *const u8,
        parameter_set_size_out: *mut usize,
        parameter_set_count_out: *mut usize,
        nal_unit_header_length_out: *mut i32,
    ) -> i32;
}

#[link(name = "IOSurface", kind = "framework")]
unsafe extern "C" {
    fn IOSurfaceLock(surface: IOSurfaceRef, options: u32, seed: *mut u32) -> i32;
    fn IOSurfaceUnlock(surface: IOSurfaceRef, options: u32, seed: *mut u32) -> i32;
}

#[link(name = "VideoToolbox", kind = "framework")]
unsafe extern "C" {
    static kVTCompressionPropertyKey_RealTime: CFStringRef;
    static kVTCompressionPropertyKey_ProfileLevel: CFStringRef;
    static kVTCompressionPropertyKey_AllowFrameReordering: CFStringRef;
    static kVTCompressionPropertyKey_MaxFrameDelayCount: CFStringRef;
    static kVTCompressionPropertyKey_AverageBitRate: CFStringRef;
    static kVTCompressionPropertyKey_ExpectedFrameRate: CFStringRef;
    static kVTCompressionPropertyKey_MaxKeyFrameInterval: CFStringRef;
    static kVTCompressionPropertyKey_MaxKeyFrameIntervalDuration: CFStringRef;
    static kVTCompressionPropertyKey_H264EntropyMode: CFStringRef;
    static kVTCompressionPropertyKey_PrioritizeEncodingSpeedOverQuality: CFStringRef;
    static kVTCompressionPropertyKey_UsingHardwareAcceleratedVideoEncoder: CFStringRef;
    static kVTProfileLevel_H264_High_AutoLevel: CFStringRef;
    static kVTH264EntropyMode_CABAC: CFStringRef;
    static kVTEncodeFrameOptionKey_ForceKeyFrame: CFStringRef;
    static kVTVideoEncoderSpecification_EnableHardwareAcceleratedVideoEncoder: CFStringRef;
    static kVTVideoEncoderSpecification_EnableLowLatencyRateControl: CFStringRef;

    fn VTCompressionSessionCreate(
        allocator: CFAllocatorRef,
        width: i32,
        height: i32,
        codec_type: u32,
        encoder_specification: CFDictionaryRef,
        source_image_buffer_attributes: CFDictionaryRef,
        compressed_data_allocator: CFAllocatorRef,
        output_callback: VTCompressionOutputCallback,
        output_callback_ref_con: *mut c_void,
        compression_session_out: *mut VTCompressionSessionRef,
    ) -> i32;
    fn VTCompressionSessionPrepareToEncodeFrames(session: VTCompressionSessionRef) -> i32;
    fn VTCompressionSessionEncodeFrame(
        session: VTCompressionSessionRef,
        image_buffer: CVPixelBufferRef,
        presentation_time_stamp: CMTime,
        duration: CMTime,
        frame_properties: CFDictionaryRef,
        source_frame_ref_con: *mut c_void,
        info_flags_out: *mut u32,
    ) -> i32;
    fn VTCompressionSessionCompleteFrames(
        session: VTCompressionSessionRef,
        until_presentation_time_stamp: CMTime,
    ) -> i32;
    fn VTCompressionSessionInvalidate(session: VTCompressionSessionRef);
    fn VTSessionSetProperty(
        session: VTCompressionSessionRef,
        property_key: CFStringRef,
        property_value: CFTypeRef,
    ) -> i32;
    fn VTSessionCopyProperty(
        session: VTCompressionSessionRef,
        property_key: CFStringRef,
        allocator: CFAllocatorRef,
        property_value_out: *mut CFTypeRef,
    ) -> i32;
    fn VTPixelTransferSessionCreate(
        allocator: CFAllocatorRef,
        pixel_transfer_session_out: *mut VTPixelTransferSessionRef,
    ) -> i32;
    fn VTPixelTransferSessionTransferImage(
        session: VTPixelTransferSessionRef,
        source_buffer: CVPixelBufferRef,
        destination_buffer: CVPixelBufferRef,
    ) -> i32;
    fn VTPixelTransferSessionInvalidate(session: VTPixelTransferSessionRef);
}

/// An encoder failure. Status codes use the VideoToolbox/CoreVideo `OSStatus`
/// numbering; the operation name makes the log actionable.
#[derive(Debug, Error)]
pub enum VideoError {
    #[error("invalid encoder configuration: {0}")]
    Config(String),
    #[error("VideoToolbox {operation} failed ({status})")]
    VideoToolbox {
        operation: &'static str,
        status: i32,
    },
    #[error("CoreVideo {operation} failed ({status})")]
    CoreVideo {
        operation: &'static str,
        status: i32,
    },
    #[error("IOSurface {operation} failed ({status})")]
    IOSurface {
        operation: &'static str,
        status: i32,
    },
    #[error("the video encoder stopped: {0}")]
    Encoder(String),
    #[error("video output failed: {0}")]
    Io(#[from] io::Error),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct EncoderConfig {
    pub width: u32,
    pub height: u32,
    pub fps: u32,
    pub bitrate: u32,
}

impl EncoderConfig {
    pub fn new(width: u32, height: u32, fps: u32, bitrate: u32) -> Result<Self, VideoError> {
        if width < 2 || height < 2 || width > 16_384 || height > 16_384 {
            return Err(VideoError::Config(format!(
                "dimensions must be between 2 and 16384, got {width}x{height}"
            )));
        }
        if !width.is_multiple_of(2) || !height.is_multiple_of(2) {
            return Err(VideoError::Config(format!(
                "H.264 4:2:0 requires even dimensions, got {width}x{height}"
            )));
        }
        if !(1..=240).contains(&fps) {
            return Err(VideoError::Config(format!(
                "fps must be between 1 and 240, got {fps}"
            )));
        }
        if !(1..=1_000_000_000).contains(&bitrate) {
            return Err(VideoError::Config(format!(
                "bitrate must be between 1 and 1000000000, got {bitrate}"
            )));
        }
        Ok(Self {
            width,
            height,
            fps,
            bitrate,
        })
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct EncoderStats {
    pub samples: u64,
    pub chunks: u64,
    pub bytes: u64,
    pub dropped: u64,
}

struct EncoderShared {
    sender: SyncSender<Vec<u8>>,
    samples: AtomicU64,
    chunks: AtomicU64,
    bytes: AtomicU64,
    dropped: AtomicU64,
    client_gone: AtomicBool,
    error: Mutex<Option<String>>,
}

impl EncoderShared {
    fn fail(&self, message: impl Into<String>) {
        let mut error = self
            .error
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        if error.is_none() {
            *error = Some(message.into());
        }
    }

    fn error(&self) -> Option<String> {
        self.error
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .clone()
    }

    fn send(&self, payload: &[u8]) {
        let mut framed = Vec::with_capacity(payload.len() + ANNEX_B_START_CODE.len() + 4);
        framed.extend_from_slice(&ANNEX_B_START_CODE);
        framed.extend_from_slice(payload);
        match self.sender.try_send(framed) {
            Ok(()) => {
                self.chunks.fetch_add(1, Ordering::Relaxed);
                self.bytes.fetch_add(
                    (payload.len() + ANNEX_B_START_CODE.len()) as u64,
                    Ordering::Relaxed,
                );
            }
            Err(TrySendError::Full(_)) => {
                self.dropped.fetch_add(1, Ordering::Relaxed);
            }
            Err(TrySendError::Disconnected(_)) => {
                self.client_gone.store(true, Ordering::Relaxed);
            }
        }
    }
}

struct CfOwned(CFTypeRef);

impl CfOwned {
    fn new(value: CFTypeRef, operation: &'static str) -> Result<Self, VideoError> {
        if value.is_null() {
            return Err(VideoError::Encoder(format!(
                "couldn't create a CoreFoundation value for {operation}"
            )));
        }
        Ok(Self(value))
    }

    fn as_ptr(&self) -> CFTypeRef {
        self.0
    }
}

impl Drop for CfOwned {
    fn drop(&mut self) {
        // SAFETY: CfOwned owns exactly one +1 reference.
        unsafe { CFRelease(self.0) };
    }
}

struct VtSession(VTCompressionSessionRef);

impl Drop for VtSession {
    fn drop(&mut self) {
        // SAFETY: the session was created with +1 retain semantics.
        unsafe {
            VTCompressionSessionInvalidate(self.0);
            CFRelease(self.0);
        }
    }
}

struct TransferSession(VTPixelTransferSessionRef);

impl Drop for TransferSession {
    fn drop(&mut self) {
        // SAFETY: the transfer session was created with +1 retain semantics.
        unsafe {
            VTPixelTransferSessionInvalidate(self.0);
            CFRelease(self.0);
        }
    }
}

struct PixelBuffer(CVPixelBufferRef);

impl Drop for PixelBuffer {
    fn drop(&mut self) {
        // SAFETY: PixelBuffer owns one CVPixelBuffer reference.
        unsafe { CVPixelBufferRelease(self.0) };
    }
}

struct PixelBufferPool(CVPixelBufferPoolRef);

impl Drop for PixelBufferPool {
    fn drop(&mut self) {
        // SAFETY: PixelBufferPool owns one pooled-buffer reference.
        unsafe { CVPixelBufferPoolRelease(self.0) };
    }
}

/// A live H.264 encoder tied to one display surface and one output channel.
pub struct VideoEncoder {
    config: EncoderConfig,
    session: VtSession,
    transfer: TransferSession,
    pool: PixelBufferPool,
    source: PixelBuffer,
    shared: Arc<EncoderShared>,
    frame_index: i64,
    completed: bool,
}

impl VideoEncoder {
    /// Create an encoder for `surface`. `sender` receives Annex-B NALs (with a
    /// leading start code, without the length prefix).
    pub fn new(
        config: EncoderConfig,
        surface: &SurfaceRef,
        sender: SyncSender<Vec<u8>>,
    ) -> Result<Self, VideoError> {
        if surface.pixel_format() != PIXEL_FORMAT_BGRA {
            return Err(VideoError::Config(format!(
                "the display surface is {:#x}, expected BGRA",
                surface.pixel_format()
            )));
        }

        let mut source = null_mut();
        // SAFETY: the surface is live and CoreVideo retains it in the buffer.
        let status = unsafe {
            CVPixelBufferCreateWithIOSurface(
                kCFAllocatorDefault,
                surface.raw(),
                null(),
                &mut source,
            )
        };
        if status != NO_ERR || source.is_null() {
            return Err(VideoError::CoreVideo {
                operation: "CVPixelBufferCreateWithIOSurface",
                status,
            });
        }
        let source = PixelBuffer(source);

        let mut transfer = null_mut();
        // SAFETY: standard public VideoToolbox constructor.
        let status = unsafe { VTPixelTransferSessionCreate(kCFAllocatorDefault, &mut transfer) };
        if status != NO_ERR || transfer.is_null() {
            return Err(VideoError::VideoToolbox {
                operation: "VTPixelTransferSessionCreate",
                status,
            });
        }
        let transfer = TransferSession(transfer);

        let pool = create_pool(config)?;
        let shared = Arc::new(EncoderShared {
            sender,
            samples: AtomicU64::new(0),
            chunks: AtomicU64::new(0),
            bytes: AtomicU64::new(0),
            dropped: AtomicU64::new(0),
            client_gone: AtomicBool::new(false),
            error: Mutex::new(None),
        });
        let session = create_session(config, &shared)?;
        let encoder = Self {
            config,
            session,
            transfer,
            pool,
            source,
            shared,
            frame_index: 0,
            completed: false,
        };
        encoder.configure()?;
        Ok(encoder)
    }

    pub fn config(&self) -> EncoderConfig {
        self.config
    }

    pub fn stats(&self) -> EncoderStats {
        EncoderStats {
            samples: self.shared.samples.load(Ordering::Relaxed),
            chunks: self.shared.chunks.load(Ordering::Relaxed),
            bytes: self.shared.bytes.load(Ordering::Relaxed),
            dropped: self.shared.dropped.load(Ordering::Relaxed),
        }
    }

    /// A fatal encoder error or a closed output channel, if one happened.
    pub fn take_error(&self) -> Option<String> {
        self.shared.error()
    }

    pub fn client_gone(&self) -> bool {
        self.shared.client_gone.load(Ordering::Relaxed)
    }

    /// Copy the current surface to NV12 and submit it to the encoder.
    pub fn encode(&mut self, surface: &SurfaceRef, force_keyframe: bool) -> Result<(), VideoError> {
        if let Some(error) = self.take_error() {
            return Err(VideoError::Encoder(error));
        }
        if surface.pixel_format() != PIXEL_FORMAT_BGRA {
            return Err(VideoError::Config(format!(
                "the display surface changed format to {:#x}",
                surface.pixel_format()
            )));
        }

        let mut destination = null_mut();
        // SAFETY: pool and output slot are valid.
        let status = unsafe {
            CVPixelBufferPoolCreatePixelBuffer(kCFAllocatorDefault, self.pool.0, &mut destination)
        };
        if status != NO_ERR || destination.is_null() {
            return Err(VideoError::CoreVideo {
                operation: "CVPixelBufferPoolCreatePixelBuffer",
                status,
            });
        }
        let destination = PixelBuffer(destination);

        // Hold a read lock for the synchronous BGRA→NV12 transfer, then release
        // it before the asynchronous encode. The encoder only sees the copy.
        // SAFETY: the surface is live and stays alive through `self.source`.
        let status = unsafe { IOSurfaceLock(surface.raw(), KIOSURFACE_LOCK_READ_ONLY, null_mut()) };
        if status != NO_ERR {
            return Err(VideoError::IOSurface {
                operation: "IOSurfaceLock",
                status,
            });
        }
        // SAFETY: source is a live BGRA pixel buffer; destination is a live
        // NV12 pixel buffer from the pool.
        let status = unsafe {
            VTPixelTransferSessionTransferImage(self.transfer.0, self.source.0, destination.0)
        };
        // SAFETY: matches the successful lock above. A non-zero unlock status
        // is not actionable if the transfer failed; report the transfer first.
        let _ = unsafe { IOSurfaceUnlock(surface.raw(), KIOSURFACE_LOCK_READ_ONLY, null_mut()) };
        if status != NO_ERR {
            return Err(VideoError::VideoToolbox {
                operation: "VTPixelTransferSessionTransferImage",
                status,
            });
        }

        let frame_properties = if force_keyframe {
            Some(cf_dictionary(&[(
                unsafe { kVTEncodeFrameOptionKey_ForceKeyFrame },
                unsafe { kCFBooleanTrue },
            )])?)
        } else {
            None
        };
        let presentation = CMTime::new(self.frame_index, self.config.fps as i32);
        let duration = CMTime::new(1, self.config.fps as i32);
        // SAFETY: session, destination pixel buffer and frame properties are
        // live for the duration of the call.
        let status = unsafe {
            VTCompressionSessionEncodeFrame(
                self.session.0,
                destination.0,
                presentation,
                duration,
                frame_properties
                    .as_ref()
                    .map_or(null(), |dictionary| dictionary.as_ptr()),
                null_mut(),
                null_mut(),
            )
        };
        drop(frame_properties);
        if status != NO_ERR {
            return Err(VideoError::VideoToolbox {
                operation: "VTCompressionSessionEncodeFrame",
                status,
            });
        }
        self.frame_index += 1;
        Ok(())
    }

    /// Flush every pending frame. Callbacks may still run until `Drop`, which
    /// is why the caller keeps its channel receiver alive while draining.
    pub fn finish(&mut self) -> Result<(), VideoError> {
        if self.completed {
            return Ok(());
        }
        self.completed = true;
        // SAFETY: the session is live.
        let status =
            unsafe { VTCompressionSessionCompleteFrames(self.session.0, CMTime::invalid()) };
        if status != NO_ERR {
            return Err(VideoError::VideoToolbox {
                operation: "VTCompressionSessionCompleteFrames",
                status,
            });
        }
        Ok(())
    }

    fn configure(&self) -> Result<(), VideoError> {
        let real_time = unsafe { kCFBooleanTrue };
        let frame_reordering = unsafe { kCFBooleanFalse };
        set_required(
            self.session.0,
            unsafe { kVTCompressionPropertyKey_RealTime },
            real_time,
            "RealTime",
        )?;
        set_required(
            self.session.0,
            unsafe { kVTCompressionPropertyKey_AllowFrameReordering },
            frame_reordering,
            "AllowFrameReordering",
        )?;

        let bitrate = cf_number(i64::from(self.config.bitrate))?;
        set_required(
            self.session.0,
            unsafe { kVTCompressionPropertyKey_AverageBitRate },
            bitrate.as_ptr(),
            "AverageBitRate",
        )?;
        let fps = cf_number(i64::from(self.config.fps))?;
        set_required(
            self.session.0,
            unsafe { kVTCompressionPropertyKey_ExpectedFrameRate },
            fps.as_ptr(),
            "ExpectedFrameRate",
        )?;

        // Settings that improve latency but are not required for correctness.
        let _ = set_optional(
            self.session.0,
            unsafe { kVTCompressionPropertyKey_MaxFrameDelayCount },
            cf_number(0)?.as_ptr(),
        );
        // The Swift helper passes `keyFrameRate: 30`, which
        // FBSimulatorControl maps to MaxKeyFrameIntervalDuration. Keep the same
        // 30-second cadence; the first frame is forced separately so every new
        // stream still starts with SPS/PPS/IDR.
        let _ = set_optional(
            self.session.0,
            unsafe { kVTCompressionPropertyKey_MaxKeyFrameInterval },
            cf_number(i64::from(self.config.fps) * 30)?.as_ptr(),
        );
        let _ = set_optional(
            self.session.0,
            unsafe { kVTCompressionPropertyKey_MaxKeyFrameIntervalDuration },
            cf_number(30)?.as_ptr(),
        );
        let _ = set_optional(
            self.session.0,
            unsafe { kVTCompressionPropertyKey_ProfileLevel },
            unsafe { kVTProfileLevel_H264_High_AutoLevel },
        );
        let _ = set_optional(
            self.session.0,
            unsafe { kVTCompressionPropertyKey_H264EntropyMode },
            unsafe { kVTH264EntropyMode_CABAC },
        );
        let _ = set_optional(
            self.session.0,
            unsafe { kVTCompressionPropertyKey_PrioritizeEncodingSpeedOverQuality },
            unsafe { kCFBooleanTrue },
        );

        // SAFETY: the session is fully configured.
        let status = unsafe { VTCompressionSessionPrepareToEncodeFrames(self.session.0) };
        if status != NO_ERR {
            return Err(VideoError::VideoToolbox {
                operation: "VTCompressionSessionPrepareToEncodeFrames",
                status,
            });
        }

        let mut hardware: CFTypeRef = null();
        // SAFETY: standard property copy; the returned value is +1 and wrapped.
        let status = unsafe {
            VTSessionCopyProperty(
                self.session.0,
                kVTCompressionPropertyKey_UsingHardwareAcceleratedVideoEncoder,
                kCFAllocatorDefault,
                &mut hardware,
            )
        };
        if status == NO_ERR && !hardware.is_null() {
            let owned = CfOwned::new(hardware, "hardware-acceleration probe")?;
            // SAFETY: both type IDs are public CoreFoundation calls.
            let is_boolean = unsafe { CFGetTypeID(owned.as_ptr()) == CFBooleanGetTypeID() };
            if is_boolean {
                // SAFETY: the type check above established CFBoolean.
                let accelerated = unsafe { CFBooleanGetValue(owned.as_ptr().cast()) } != 0;
                eprintln!("hardware={accelerated}");
            }
        } else if !hardware.is_null() {
            // SAFETY: an error can still leave a +1 value in the out-parameter.
            unsafe { CFRelease(hardware) };
        }
        Ok(())
    }
}

impl Drop for VideoEncoder {
    fn drop(&mut self) {
        if !self.completed {
            // SAFETY: best-effort flush before invalidation.
            let _ =
                unsafe { VTCompressionSessionCompleteFrames(self.session.0, CMTime::invalid()) };
        }
        // The session wrapper invalidates and releases; the Arc remains alive
        // until after the session is gone, so no callback can use a dangling
        // pointer.
    }
}

fn set_required(
    session: VTCompressionSessionRef,
    key: CFStringRef,
    value: CFTypeRef,
    name: &'static str,
) -> Result<(), VideoError> {
    let status = set_optional(session, key, value);
    if status == NO_ERR {
        Ok(())
    } else {
        Err(VideoError::VideoToolbox {
            operation: name,
            status,
        })
    }
}

fn set_optional(session: VTCompressionSessionRef, key: CFStringRef, value: CFTypeRef) -> i32 {
    // SAFETY: session/key/value are live; VideoToolbox copies the value.
    unsafe { VTSessionSetProperty(session, key, value) }
}

fn create_pool(config: EncoderConfig) -> Result<PixelBufferPool, VideoError> {
    let width = cf_number(i64::from(config.width))?;
    let height = cf_number(i64::from(config.height))?;
    let format = cf_number(i64::from(PIXEL_FORMAT_NV12_VIDEO_RANGE))?;
    let surface_properties = cf_dictionary(&[])?;
    let pixel_attributes = cf_dictionary(&[
        (unsafe { kCVPixelBufferWidthKey }, width.as_ptr()),
        (unsafe { kCVPixelBufferHeightKey }, height.as_ptr()),
        (unsafe { kCVPixelBufferPixelFormatTypeKey }, format.as_ptr()),
        (
            unsafe { kCVPixelBufferIOSurfacePropertiesKey },
            surface_properties.as_ptr(),
        ),
    ])?;
    let pool_attributes = cf_dictionary(&[(
        unsafe { kCVPixelBufferPoolMinimumBufferCountKey },
        cf_number(6)?.as_ptr(),
    )])?;

    let mut pool = null_mut();
    // SAFETY: both attribute dictionaries are live for the call.
    let status = unsafe {
        CVPixelBufferPoolCreate(
            kCFAllocatorDefault,
            pool_attributes.as_ptr(),
            pixel_attributes.as_ptr(),
            &mut pool,
        )
    };
    if status != NO_ERR || pool.is_null() {
        return Err(VideoError::CoreVideo {
            operation: "CVPixelBufferPoolCreate",
            status,
        });
    }
    Ok(PixelBufferPool(pool))
}

fn create_session(
    config: EncoderConfig,
    shared: &Arc<EncoderShared>,
) -> Result<VtSession, VideoError> {
    let hardware = cf_dictionary(&[
        (
            unsafe { kVTVideoEncoderSpecification_EnableHardwareAcceleratedVideoEncoder },
            unsafe { kCFBooleanTrue },
        ),
        (
            unsafe { kVTVideoEncoderSpecification_EnableLowLatencyRateControl },
            unsafe { kCFBooleanTrue },
        ),
    ])?;

    let refcon = Arc::as_ptr(shared).cast_mut().cast();
    let mut session = null_mut();
    // SAFETY: every argument is live; the callback only uses the Arc pointer,
    // and the Arc outlives the session.
    let mut status = unsafe {
        VTCompressionSessionCreate(
            kCFAllocatorDefault,
            config.width as i32,
            config.height as i32,
            CODEC_TYPE_H264,
            hardware.as_ptr(),
            null(),
            null(),
            output_callback,
            refcon,
            &mut session,
        )
    };
    if status != NO_ERR || session.is_null() {
        eprintln!(
            "ios-sim-stream: hardware encoder unavailable ({status}), trying the default encoder"
        );
        if !session.is_null() {
            // SAFETY: a partially created session still carries a +1 reference.
            unsafe { CFRelease(session) };
        }
        session = null_mut();
        // SAFETY: same as above, with no encoder specification.
        status = unsafe {
            VTCompressionSessionCreate(
                kCFAllocatorDefault,
                config.width as i32,
                config.height as i32,
                CODEC_TYPE_H264,
                null(),
                null(),
                null(),
                output_callback,
                refcon,
                &mut session,
            )
        };
    }
    if status != NO_ERR || session.is_null() {
        return Err(VideoError::VideoToolbox {
            operation: "VTCompressionSessionCreate",
            status,
        });
    }
    Ok(VtSession(session))
}

fn cf_number(value: i64) -> Result<CfOwned, VideoError> {
    let mut value = value;
    // SAFETY: the value pointer is valid for a SInt64 read.
    let number = unsafe {
        CFNumberCreate(
            kCFAllocatorDefault,
            KCF_NUMBER_SINT64_TYPE,
            (&mut value as *mut i64).cast(),
        )
    };
    CfOwned::new(number, "CFNumberCreate")
}

fn cf_dictionary(pairs: &[(CFStringRef, CFTypeRef)]) -> Result<CfOwned, VideoError> {
    let keys: Vec<CFTypeRef> = pairs.iter().map(|(key, _)| *key).collect();
    let values: Vec<CFTypeRef> = pairs.iter().map(|(_, value)| *value).collect();
    // SAFETY: the key/value arrays match the count and outlive the call.
    let dictionary = unsafe {
        CFDictionaryCreate(
            kCFAllocatorDefault,
            keys.as_ptr(),
            values.as_ptr(),
            pairs.len() as isize,
            &raw const kCFTypeDictionaryKeyCallBacks,
            &raw const kCFTypeDictionaryValueCallBacks,
        )
    };
    CfOwned::new(dictionary, "CFDictionaryCreate")
}

unsafe extern "C" fn output_callback(
    refcon: *mut c_void,
    _source_frame_refcon: *mut c_void,
    status: i32,
    _info_flags: u32,
    sample_buffer: CMSampleBufferRef,
) {
    if refcon.is_null() {
        return;
    }
    // SAFETY: the refcon is Arc::as_ptr(&EncoderShared), which stays alive for
    // the lifetime of the compression session.
    let shared = unsafe { &*(refcon as *const EncoderShared) };
    if status != NO_ERR {
        shared.fail(format!("VideoToolbox encode failed ({status})"));
        return;
    }
    if sample_buffer.is_null() {
        return;
    }
    let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        // SAFETY: the sample buffer belongs to this callback invocation.
        unsafe { emit_sample(shared, sample_buffer) }
    }));
    match result {
        Ok(Ok(())) => {}
        Ok(Err(error)) => shared.fail(error.to_string()),
        Err(_) => shared.fail("the encoder callback panicked"),
    }
}

unsafe fn emit_sample(
    shared: &EncoderShared,
    sample_buffer: CMSampleBufferRef,
) -> Result<(), VideoError> {
    // SAFETY: all objects belong to the live sample buffer.
    let format = unsafe { CMSampleBufferGetFormatDescription(sample_buffer) };
    // SAFETY: same.
    let block = unsafe { CMSampleBufferGetDataBuffer(sample_buffer) };
    if block.is_null() {
        return Ok(());
    }

    // SAFETY: the block buffer belongs to the sample buffer.
    let length = unsafe { CMBlockBufferGetDataLength(block) };
    if length == 0 {
        return Ok(());
    }
    let mut data = vec![0u8; length];
    // SAFETY: `data` has exactly `length` bytes of writable storage.
    let status = unsafe { CMBlockBufferCopyDataBytes(block, 0, length, data.as_mut_ptr().cast()) };
    if status != NO_ERR {
        return Err(VideoError::CoreVideo {
            operation: "CMBlockBufferCopyDataBytes",
            status,
        });
    }

    let mut nal_length = 4i32;
    if !format.is_null() {
        // SAFETY: passing null pointer/size asks only for the header length.
        let status = unsafe {
            CMVideoFormatDescriptionGetH264ParameterSetAtIndex(
                format,
                0,
                null_mut(),
                null_mut(),
                null_mut(),
                &mut nal_length,
            )
        };
        if status != NO_ERR {
            nal_length = 4;
        }
    }
    let nal_length = nal_length.clamp(1, 4) as usize;
    let nals = split_avcc(&data, nal_length);
    if nals.is_empty() {
        return Ok(());
    }

    let keyframe = nals
        .iter()
        .any(|nal| nal.first().is_some_and(|byte| byte & 0x1f == 5));
    let mut emitted_parameter_sets = false;
    if keyframe && !format.is_null() {
        let parameter_sets = unsafe { parameter_sets(format) };
        emitted_parameter_sets = !parameter_sets.is_empty();
        for parameter_set in parameter_sets {
            shared.send(&parameter_set);
        }
    }

    let mut slices = 0u64;
    for nal in nals {
        let Some(header) = nal.first() else {
            continue;
        };
        let nal_type = header & 0x1f;
        // Parameter sets are emitted from the format description above, so
        // skip copies that some encoders include in the sample itself.
        if emitted_parameter_sets && (nal_type == 7 || nal_type == 8) {
            continue;
        }
        if nal_type == 1 || nal_type == 5 {
            slices += 1;
        }
        shared.send(nal);
    }
    if slices > 0 {
        shared.samples.fetch_add(1, Ordering::Relaxed);
    }
    Ok(())
}

unsafe fn parameter_sets(format: CMFormatDescriptionRef) -> Vec<Vec<u8>> {
    let mut count = 0usize;
    // SAFETY: only the count out-parameter is read.
    let status = unsafe {
        CMVideoFormatDescriptionGetH264ParameterSetAtIndex(
            format,
            0,
            null_mut(),
            null_mut(),
            &mut count,
            null_mut(),
        )
    };
    if status != NO_ERR {
        return Vec::new();
    }
    let mut sets = Vec::with_capacity(count);
    for index in 0..count {
        let mut pointer: *const u8 = null();
        let mut size = 0usize;
        // SAFETY: the index is below the count just returned.
        let status = unsafe {
            CMVideoFormatDescriptionGetH264ParameterSetAtIndex(
                format,
                index,
                &mut pointer,
                &mut size,
                null_mut(),
                null_mut(),
            )
        };
        if status == NO_ERR && !pointer.is_null() && size > 0 {
            // SAFETY: the format description owns this buffer for at least the
            // duration of the callback.
            sets.push(unsafe { slice::from_raw_parts(pointer, size) }.to_vec());
        }
    }
    sets
}

/// Split an AVCC sample into NAL slices. A truncated or zero-length entry ends
/// the scan instead of returning a partial NAL.
pub fn split_avcc(data: &[u8], nal_length_size: usize) -> Vec<&[u8]> {
    if !(1..=4).contains(&nal_length_size) {
        return Vec::new();
    }
    let mut nals = Vec::new();
    let mut offset = 0usize;
    while offset + nal_length_size <= data.len() {
        let mut length = 0usize;
        for byte in &data[offset..offset + nal_length_size] {
            length = (length << 8) | usize::from(*byte);
        }
        offset += nal_length_size;
        if length == 0 || offset + length > data.len() {
            break;
        }
        nals.push(&data[offset..offset + length]);
        offset += length;
    }
    nals
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn split_avcc_reads_four_byte_lengths() {
        let data = [0, 0, 0, 3, 0x67, 0x42, 0x00, 0, 0, 0, 2, 0x68, 0xce];
        let nals = split_avcc(&data, 4);
        assert_eq!(nals, vec![&[0x67, 0x42, 0x00][..], &[0x68, 0xce][..]]);
    }

    #[test]
    fn split_avcc_reads_two_byte_lengths() {
        let data = [0, 2, 0x65, 0x88, 0, 1, 0x41];
        assert_eq!(split_avcc(&data, 2), vec![&[0x65, 0x88][..], &[0x41][..]]);
    }

    #[test]
    fn split_avcc_stops_at_a_truncated_or_zero_length_entry() {
        let truncated = [0, 0, 0, 5, 0x65, 0x88];
        assert!(split_avcc(&truncated, 4).is_empty());
        let zero = [0, 0, 0, 0, 0x65];
        assert!(split_avcc(&zero, 4).is_empty());
        let bad_length_size = [0, 0, 0, 0];
        assert!(split_avcc(&bad_length_size, 5).is_empty());
    }

    #[test]
    fn cm_time_layout_is_24_bytes() {
        assert_eq!(std::mem::size_of::<CMTime>(), 24);
        assert_eq!(CMTime::new(1, 60).flags, 1);
        assert_eq!(CMTime::invalid().timescale, 0);
    }

    #[test]
    fn encoder_configuration_requires_even_dimensions() {
        assert!(EncoderConfig::new(602, 1310, 60, 4_000_000).is_ok());
        assert!(EncoderConfig::new(603, 1310, 60, 4_000_000).is_err());
        assert!(EncoderConfig::new(602, 1310, 0, 4_000_000).is_err());
        assert!(EncoderConfig::new(602, 1310, 60, 0).is_err());
    }
}
