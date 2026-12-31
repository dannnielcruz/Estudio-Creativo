//! Grabador de Mac con ScreenCaptureKit (macOS 13 o posterior): imagen y sonido del equipo; el micrófono llega
//! por AVCapture y se suma en `mix`. Escribe un MP4 (H.264 + AAC). Nada de aquí debe poder cerrar la app:
//! las excepciones de Objective-C se atrapan y los errores vuelven como texto.

#![allow(deprecated)]

use super::mix::{fit, Mixer, RATE};
use block2::RcBlock;
use dispatch2::{DispatchQueue, DispatchQueueAttr, DispatchRetained};
use objc2::rc::Retained;
use objc2::runtime::{AnyObject, Bool, NSObject, NSObjectProtocol, ProtocolObject};
use objc2::{define_class, msg_send, AnyThread};
use objc2_av_foundation as av;
use objc2_av_foundation::AVCaptureAudioDataOutputSampleBufferDelegate;
use objc2_avf_audio as audio;
use objc2_core_audio_types::AudioStreamBasicDescription;
use objc2_core_foundation::CFRetained;
use objc2_core_media as cm;
use objc2_foundation::{NSArray, NSDictionary, NSError, NSNumber, NSProcessInfo, NSString, NSURL};
use objc2_screen_capture_kit as sc;
use objc2_screen_capture_kit::{SCStreamDelegate, SCStreamOutput};
use std::path::{Path, PathBuf};
use std::ptr::NonNull;
use std::sync::mpsc;
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant};

const SOUND: usize = 0;
const MIC: usize = 1;
const LPCM: u32 = u32::from_be_bytes(*b"lpcm");
const AAC: u32 = u32::from_be_bytes(*b"aac ");
const FLOAT: u32 = 1;
const PACKED: u32 = 1 << 3;
const NON_INTERLEAVED: u32 = 1 << 5;

pub const NEEDS_13: &str = "Grabar la pantalla en Mac necesita macOS 13 (Ventura) o posterior.";
const NO_PERMISSION: &str = "Falta el permiso. Activa Estudio Creativo en Ajustes del Sistema → Privacidad y seguridad → Grabación de pantalla y audio del sistema, cierra la app y vuelve a abrirla.";

/// Objetos de Apple que se usan desde varios hilos, siempre bajo el candado.
struct Shared<T>(T);
unsafe impl<T> Send for Shared<T> {}

struct Recorder {
    stream: Retained<sc::SCStream>,
    mic: Option<Retained<av::AVCaptureSession>>,
    writer: Retained<av::AVAssetWriter>,
    video: Retained<av::AVAssetWriterInput>,
    audio: Option<(Retained<av::AVAssetWriterInput>, Mixer)>,
    /// Hora del primer fotograma: el cero del video y del audio.
    t0: Option<f64>,
    last: Option<CFRetained<cm::CMSampleBuffer>>,
    // Se guardan vivos mientras se graba.
    _output: Retained<Output>,
    _queue: DispatchRetained<DispatchQueue>,
}

#[derive(Default)]
struct State {
    rec: Option<Shared<Recorder>>,
    generation: u64,
    started: Option<Instant>,
    finishing: bool,
    done: u64,
    error: String,
    sound: bool,
    mic: bool,
    level: f32,
}

static STATE: Mutex<State> =
    Mutex::new(State { rec: None, generation: 0, started: None, finishing: false, done: 0, error: String::new(), sound: false, mic: false, level: 0.0 });

fn state() -> MutexGuard<'static, State> {
    STATE.lock().unwrap_or_else(|e| e.into_inner())
}

/// Ejecuta llamadas a Apple atrapando sus excepciones, que si no cerrarían la app.
fn guard<R>(f: impl FnOnce() -> Result<R, String>) -> Result<R, String> {
    objc2::exception::catch(std::panic::AssertUnwindSafe(f))
        .unwrap_or_else(|e| Err(format!("El Mac no pudo grabar la pantalla: {}", e.map_or_else(|| "error desconocido".into(), |e| e.to_string()))))
}

fn supported() -> Result<(), String> {
    if NSProcessInfo::processInfo().operatingSystemVersion().majorVersion >= 13 {
        Ok(())
    } else {
        Err(NEEDS_13.into())
    }
}

/// El permiso de «Grabación de pantalla». La primera vez macOS muestra su aviso y hay que reabrir la app.
fn permission() -> Result<(), String> {
    use objc2_core_graphics::{CGPreflightScreenCaptureAccess, CGRequestScreenCaptureAccess};
    if CGPreflightScreenCaptureAccess() || CGRequestScreenCaptureAccess() {
        Ok(())
    } else {
        Err(NO_PERMISSION.into())
    }
}

fn wait<T>(rx: mpsc::Receiver<T>, seconds: u64) -> Result<T, String> {
    rx.recv_timeout(Duration::from_secs(seconds)).map_err(|_| "El sistema tardó demasiado en responder.".into())
}

fn shareable() -> Result<Retained<sc::SCShareableContent>, String> {
    let (tx, rx) = mpsc::channel::<Result<Shared<Retained<sc::SCShareableContent>>, String>>();
    let done = RcBlock::new(move |content: *mut sc::SCShareableContent, error: *mut NSError| {
        let result = match unsafe { Retained::retain(content) } {
            Some(c) => Ok(Shared(c)),
            None => Err(unsafe { error.as_ref() }.map_or_else(|| NO_PERMISSION.to_string(), |e| e.localizedDescription().to_string())),
        };
        let _ = tx.send(result);
    });
    unsafe { sc::SCShareableContent::getShareableContentExcludingDesktopWindows_onScreenWindowsOnly_completionHandler(true, true, &done) };
    wait(rx, 20)?.map(|c| c.0)
}

fn window_name(w: &sc::SCWindow) -> Option<String> {
    let title = unsafe { w.title() }.map(|t| t.to_string()).filter(|t| !t.is_empty())?;
    let frame = unsafe { w.frame() };
    if unsafe { w.windowLayer() } != 0 || frame.size.width < 100.0 || frame.size.height < 100.0 {
        return None;
    }
    let app = unsafe { w.owningApplication() }.map(|a| unsafe { a.applicationName() }.to_string()).unwrap_or_default();
    Some(if app.is_empty() { title } else { format!("{app} — {title}") })
}

/// Lo que se puede grabar: (identificador, nombre).
pub fn sources() -> Result<Vec<(String, String)>, String> {
    supported()?;
    permission()?;
    guard(|| {
        let content = shareable()?;
        let mut out = Vec::new();
        for (i, d) in unsafe { content.displays() }.iter().enumerate() {
            let (w, h) = unsafe { (d.width(), d.height()) };
            out.push((format!("display:{}", unsafe { d.displayID() }), format!("Pantalla {} ({w}×{h})", i + 1)));
        }
        for w in unsafe { content.windows() }.iter() {
            if let Some(name) = window_name(&w) {
                out.push((format!("window:{}", unsafe { w.windowID() }), name));
            }
        }
        Ok(out)
    })
}

/// El filtro de lo elegido y su tamaño en píxeles.
fn filter_for(source: &str) -> Result<(Retained<sc::SCContentFilter>, (usize, usize)), String> {
    let content = shareable()?;
    let (kind, id) = source.split_once(':').unwrap_or(("display", ""));
    let id: Option<u32> = id.parse().ok();
    if kind == "window" {
        for w in unsafe { content.windows() }.iter() {
            if Some(unsafe { w.windowID() }) == id {
                let frame = unsafe { w.frame() };
                let filter = unsafe { sc::SCContentFilter::initWithDesktopIndependentWindow(sc::SCContentFilter::alloc(), &w) };
                return Ok((filter, fit(frame.size.width * 2.0, frame.size.height * 2.0)));
            }
        }
        return Err("Esa ventana ya no está abierta. Vuelve a elegir.".into());
    }
    let displays = unsafe { content.displays() };
    let display = displays.iter().find(|d| Some(unsafe { d.displayID() }) == id).or_else(|| displays.firstObject()).ok_or("No hay ninguna pantalla que grabar.")?;
    let mode = objc2_core_graphics::CGDisplayCopyDisplayMode(unsafe { display.displayID() });
    let mut size = (
        objc2_core_graphics::CGDisplayModeGetPixelWidth(mode.as_deref()) as f64,
        objc2_core_graphics::CGDisplayModeGetPixelHeight(mode.as_deref()) as f64,
    );
    if size.0 < 1.0 || size.1 < 1.0 {
        size = unsafe { (display.width() as f64, display.height() as f64) };
    }
    let none = NSArray::<sc::SCWindow>::new();
    let filter = unsafe { sc::SCContentFilter::initWithDisplay_excludingWindows(sc::SCContentFilter::alloc(), &display, &none) };
    Ok((filter, fit(size.0, size.1)))
}

type Settings = Retained<NSDictionary<NSString, AnyObject>>;

fn dict(pairs: &[(&NSString, &AnyObject)]) -> Settings {
    let keys: Vec<&NSString> = pairs.iter().map(|p| p.0).collect();
    let values: Vec<&AnyObject> = pairs.iter().map(|p| p.1).collect();
    NSDictionary::from_slices(&keys, &values)
}

fn key(k: Option<&'static NSString>) -> Result<&'static NSString, String> {
    k.ok_or_else(|| "A este Mac le falta una función de video.".into())
}

fn video_settings(width: usize, height: usize) -> Result<Settings, String> {
    unsafe {
        let rate = NSNumber::new_usize((width * height * 3).clamp(2_000_000, 8_000_000));
        let compression = dict(&[(key(av::AVVideoAverageBitRateKey)?, &rate)]);
        Ok(dict(&[
            (key(av::AVVideoCodecKey)?, key(av::AVVideoCodecTypeH264)?),
            (key(av::AVVideoWidthKey)?, &NSNumber::new_usize(width)),
            (key(av::AVVideoHeightKey)?, &NSNumber::new_usize(height)),
            (key(av::AVVideoCompressionPropertiesKey)?, &compression),
        ]))
    }
}

fn aac_settings() -> Result<Settings, String> {
    unsafe {
        Ok(dict(&[
            (key(audio::AVFormatIDKey)?, &NSNumber::new_u32(AAC)),
            (key(audio::AVSampleRateKey)?, &NSNumber::new_i64(RATE)),
            (key(audio::AVNumberOfChannelsKey)?, &NSNumber::new_u32(2)),
            (key(audio::AVEncoderBitRateKey)?, &NSNumber::new_u32(160_000)),
        ]))
    }
}

/// El micrófono entrega el mismo formato que el sonido del equipo.
fn pcm_settings() -> Result<Settings, String> {
    unsafe {
        Ok(dict(&[
            (key(audio::AVFormatIDKey)?, &NSNumber::new_u32(LPCM)),
            (key(audio::AVSampleRateKey)?, &NSNumber::new_i64(RATE)),
            (key(audio::AVNumberOfChannelsKey)?, &NSNumber::new_u32(2)),
            (key(audio::AVLinearPCMBitDepthKey)?, &NSNumber::new_u32(32)),
            (key(audio::AVLinearPCMIsFloatKey)?, &NSNumber::new_bool(true)),
            (key(audio::AVLinearPCMIsBigEndianKey)?, &NSNumber::new_bool(false)),
            (key(audio::AVLinearPCMIsNonInterleaved)?, &NSNumber::new_bool(false)),
        ]))
    }
}

fn mic_permission() -> Result<(), String> {
    const DENIED: &str = "Falta el permiso del micrófono. Actívalo en Ajustes del Sistema → Privacidad y seguridad → Micrófono, o graba sin micrófono.";
    let kind = unsafe { av::AVMediaTypeAudio }.ok_or("Este Mac no tiene captura de audio.")?;
    let status = unsafe { av::AVCaptureDevice::authorizationStatusForMediaType(kind) };
    if status == av::AVAuthorizationStatus::Authorized {
        return Ok(());
    }
    if status != av::AVAuthorizationStatus::NotDetermined {
        return Err(DENIED.into());
    }
    let (tx, rx) = mpsc::channel();
    let done = RcBlock::new(move |ok: Bool| {
        let _ = tx.send(ok.as_bool());
    });
    unsafe { av::AVCaptureDevice::requestAccessForMediaType_completionHandler(kind, &done) };
    if wait(rx, 120)? {
        Ok(())
    } else {
        Err(DENIED.into())
    }
}

fn mic_session(output: &Output, queue: &DispatchQueue) -> Result<Retained<av::AVCaptureSession>, String> {
    let kind = unsafe { av::AVMediaTypeAudio }.ok_or("Este Mac no tiene captura de audio.")?;
    let device = unsafe { av::AVCaptureDevice::defaultDeviceWithMediaType(kind) }.ok_or("No hay ningún micrófono conectado.")?;
    let input = unsafe { av::AVCaptureDeviceInput::deviceInputWithDevice_error(&device) }.map_err(|e| e.localizedDescription().to_string())?;
    unsafe {
        let session = av::AVCaptureSession::new();
        let data = av::AVCaptureAudioDataOutput::new();
        data.setAudioSettings(Some(&*pcm_settings()?));
        data.setSampleBufferDelegate_queue(Some(ProtocolObject::from_ref(output)), Some(queue));
        if !session.canAddInput(&input) || !session.canAddOutput(&data) {
            return Err("No se pudo abrir el micrófono.".into());
        }
        session.addInput(&input);
        session.addOutput(&data);
        session.startRunning();
        Ok(session)
    }
}

// ---------- Lo que llega mientras se graba ----------

define_class!(
    // SAFETY: NSObject no pone condiciones a sus subclases y esta no tiene estado propio.
    #[unsafe(super(NSObject))]
    #[name = "EstudioScreenOutput"]
    struct Output;

    unsafe impl NSObjectProtocol for Output {}

    unsafe impl SCStreamOutput for Output {
        #[unsafe(method(stream:didOutputSampleBuffer:ofType:))]
        fn screen_output(&self, _stream: &sc::SCStream, sample: &cm::CMSampleBuffer, kind: sc::SCStreamOutputType) {
            if kind == sc::SCStreamOutputType::Screen {
                receive(|rec| frame(rec, sample));
            } else {
                receive(|rec| sound(rec, sample, SOUND));
            }
        }
    }

    unsafe impl AVCaptureAudioDataOutputSampleBufferDelegate for Output {
        #[unsafe(method(captureOutput:didOutputSampleBuffer:fromConnection:))]
        fn mic_output(&self, _output: &av::AVCaptureOutput, sample: &cm::CMSampleBuffer, _connection: &av::AVCaptureConnection) {
            receive(|rec| sound(rec, sample, MIC));
        }
    }

    unsafe impl SCStreamDelegate for Output {
        #[unsafe(method(stream:didStopWithError:))]
        fn stopped(&self, _stream: &sc::SCStream, _error: &NSError) {
            // La persona dejó de compartir desde el sistema, o se cerró la ventana: se guarda lo grabado.
            std::thread::spawn(stop);
        }
    }
);

fn receive(f: impl FnOnce(&mut Recorder) -> Result<Option<f32>, String>) {
    let mut s = state();
    let Some(rec) = s.rec.as_mut() else { return };
    match guard(|| f(&mut rec.0)) {
        Ok(Some(level)) => s.level = level,
        Ok(None) => {}
        Err(e) => s.error = e,
    }
}

fn writing(writer: &av::AVAssetWriter) -> bool {
    unsafe { writer.status() == av::AVAssetWriterStatus::Writing }
}

fn frame(rec: &mut Recorder, sample: &cm::CMSampleBuffer) -> Result<Option<f32>, String> {
    // Sin imagen: la pantalla no cambió.
    if unsafe { cm::CMSampleBufferGetImageBuffer(sample) }.is_none() || !writing(&rec.writer) {
        return Ok(None);
    }
    let time = unsafe { cm::CMSampleBufferGetPresentationTimeStamp(sample) };
    if rec.t0.is_none() {
        unsafe { rec.writer.startSessionAtSourceTime(time) };
        rec.t0 = Some(unsafe { time.seconds() });
    }
    if unsafe { rec.video.isReadyForMoreMediaData() } {
        unsafe { rec.video.appendSampleBuffer(sample) };
        rec.last = Some(unsafe { CFRetained::retain(NonNull::from(sample)) });
    }
    Ok(None)
}

/// Las muestras de un bloque de audio en estéreo.
fn samples(sample: &cm::CMSampleBuffer) -> Option<Vec<[f32; 2]>> {
    let format = unsafe { cm::CMSampleBufferGetFormatDescription(sample) }?;
    let asbd = unsafe { cm::CMAudioFormatDescriptionGetStreamBasicDescription(&format).as_ref() }?;
    if asbd.mFormatID != LPCM || asbd.mFormatFlags & FLOAT == 0 || asbd.mBitsPerChannel != 32 || asbd.mSampleRate as i64 != RATE {
        return None;
    }
    let channels = asbd.mChannelsPerFrame.max(1) as usize;
    let frames = usize::try_from(unsafe { cm::CMSampleBufferGetNumSamples(sample) }).ok()?;
    let data = unsafe { cm::CMSampleBufferGetDataBuffer(sample) }?;
    let bytes = unsafe { cm::CMBlockBufferGetDataLength(&data) };
    let mut raw = vec![0f32; bytes / 4];
    let status = unsafe { cm::CMBlockBufferCopyDataBytes(&data, 0, raw.len() * 4, NonNull::new(raw.as_mut_ptr().cast())?) };
    if status != 0 {
        return None;
    }
    let planar = asbd.mFormatFlags & NON_INTERLEAVED != 0;
    let plane = raw.len() / channels;
    let at = |frame: usize, channel: usize| {
        let channel = channel.min(channels - 1);
        let i = if planar { channel * plane + frame } else { frame * channels + channel };
        raw.get(i).copied().unwrap_or(0.0)
    };
    Some((0..frames).map(|f| [at(f, 0), at(f, 1)]).collect())
}

fn sound(rec: &mut Recorder, sample: &cm::CMSampleBuffer, source: usize) -> Result<Option<f32>, String> {
    let Some((_, mixer)) = rec.audio.as_mut() else { return Ok(None) };
    let Some(t0) = rec.t0 else { return Ok(None) };
    let frames = samples(sample).ok_or("El Mac entregó el audio en un formato que la app no entiende.")?;
    let mut pts = unsafe { cm::CMSampleBufferGetPresentationTimeStamp(sample) };
    // El micrófono puede venir con la hora de su propio reloj: se pasa a la del equipo, que es la de la imagen.
    if source == MIC {
        if let Some(clock) = rec.mic.as_ref().and_then(|m| unsafe { m.synchronizationClock() }) {
            pts = unsafe { cm::CMSyncConvertTime(pts, &clock, &cm::CMClockGetHostTimeClock()) };
        }
    }
    let time = unsafe { pts.seconds() };
    mixer.add(source, ((time - t0) * RATE as f64).round() as i64, &frames);
    let peak = frames.iter().fold(0f32, |m, f| m.max(f[0].abs()).max(f[1].abs()));
    write_audio(rec, false)?;
    Ok(Some(peak.min(1.0)))
}

/// Pasa al archivo el audio ya mezclado.
fn write_audio(rec: &mut Recorder, all: bool) -> Result<(), String> {
    let Some((input, mixer)) = rec.audio.as_mut() else { return Ok(()) };
    let Some(t0) = rec.t0 else { return Ok(()) };
    if !writing(&rec.writer) || !unsafe { input.isReadyForMoreMediaData() } {
        return Ok(());
    }
    let Some((at, mut data)) = mixer.drain(all) else { return Ok(()) };
    const FAIL: &str = "No se pudo guardar el audio.";
    let mut asbd = AudioStreamBasicDescription {
        mSampleRate: RATE as f64,
        mFormatID: LPCM,
        mFormatFlags: FLOAT | PACKED,
        mBytesPerPacket: 8,
        mFramesPerPacket: 1,
        mBytesPerFrame: 8,
        mChannelsPerFrame: 2,
        mBitsPerChannel: 32,
        mReserved: 0,
    };
    let size = data.len() * 4;
    let count = (data.len() / 2) as cm::CMItemCount;
    unsafe {
        let mut format: *const cm::CMAudioFormatDescription = std::ptr::null();
        let status = cm::CMAudioFormatDescriptionCreate(None, NonNull::from(&mut asbd), 0, std::ptr::null(), 0, std::ptr::null(), None, NonNull::from(&mut format));
        let format = CFRetained::from_raw(NonNull::new(format.cast_mut()).filter(|_| status == 0).ok_or(FAIL)?);
        let mut block: *mut cm::CMBlockBuffer = std::ptr::null_mut();
        // Memoria propia del bloque (1 = reservarla ya).
        let status = cm::CMBlockBufferCreateWithMemoryBlock(None, std::ptr::null_mut(), size, None, std::ptr::null(), 0, size, 1, NonNull::from(&mut block));
        let block = CFRetained::from_raw(NonNull::new(block).filter(|_| status == 0).ok_or(FAIL)?);
        if cm::CMBlockBufferReplaceDataBytes(NonNull::new(data.as_mut_ptr().cast()).ok_or(FAIL)?, &block, 0, size) != 0 {
            return Err(FAIL.into());
        }
        let time = cm::CMTime::new(((t0 * RATE as f64).round() as i64) + at, RATE as i32);
        let mut sample: *mut cm::CMSampleBuffer = std::ptr::null_mut();
        let status = cm::CMAudioSampleBufferCreateReadyWithPacketDescriptions(None, &block, &format, count, time, std::ptr::null(), NonNull::from(&mut sample));
        let sample = CFRetained::from_raw(NonNull::new(sample).filter(|_| status == 0).ok_or(FAIL)?);
        input.appendSampleBuffer(&sample);
    }
    Ok(())
}

// ---------- Empezar y terminar ----------

pub fn start(path: PathBuf, source: &str, want_mic: bool, want_sound: bool, max_seconds: u32) -> Result<(), String> {
    supported()?;
    permission()?;
    {
        let s = state();
        if s.rec.is_some() || s.finishing {
            return Err("Ya hay una grabación en marcha.".into());
        }
    }
    guard(|| {
        if want_mic {
            mic_permission()?;
        }
        begin(&path, source, want_mic, want_sound)
    })
    .inspect_err(|_| {
        state().rec = None;
    })?;
    let generation = state().generation;
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(u64::from(max_seconds)));
        if state().generation == generation {
            stop();
        }
    });
    Ok(())
}

fn begin(path: &Path, source: &str, want_mic: bool, want_sound: bool) -> Result<(), String> {
    let (filter, (width, height)) = filter_for(source)?;
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let _ = std::fs::remove_file(path);
    let url = NSURL::fileURLWithPath(&NSString::from_str(&path.to_string_lossy()));
    let file_type = unsafe { av::AVFileTypeMPEG4 }.ok_or("Este Mac no puede escribir MP4.")?;
    let writer = unsafe { av::AVAssetWriter::assetWriterWithURL_fileType_error(&url, file_type) }.map_err(|e| e.localizedDescription().to_string())?;
    let input = |kind: Option<&'static av::AVMediaType>, settings: Settings| -> Result<Retained<av::AVAssetWriterInput>, String> {
        let kind = kind.ok_or("Este Mac no puede escribir video.")?;
        unsafe {
            let input = av::AVAssetWriterInput::assetWriterInputWithMediaType_outputSettings(kind, Some(&settings));
            input.setExpectsMediaDataInRealTime(true);
            if !writer.canAddInput(&input) {
                return Err("Este Mac no puede grabar con ese tamaño.".into());
            }
            writer.addInput(&input);
            Ok(input)
        }
    };
    let video = input(unsafe { av::AVMediaTypeVideo }, video_settings(width, height)?)?;
    let audio = if want_mic || want_sound {
        Some((input(unsafe { av::AVMediaTypeAudio }, aac_settings()?)?, Mixer::new(want_sound, want_mic)))
    } else {
        None
    };
    if !unsafe { writer.startWriting() } {
        return Err("No se pudo crear el archivo de la grabación.".into());
    }

    let output: Retained<Output> = unsafe { msg_send![Output::alloc(), init] };
    let queue = DispatchQueue::new("app.estudio.screenrec", DispatchQueueAttr::SERIAL);
    let stream = unsafe {
        let config = sc::SCStreamConfiguration::new();
        config.setWidth(width);
        config.setHeight(height);
        config.setMinimumFrameInterval(cm::CMTime::new(1, 30));
        config.setQueueDepth(6);
        config.setShowsCursor(true);
        config.setPixelFormat(objc2_core_video::kCVPixelFormatType_32BGRA);
        if want_sound {
            config.setCapturesAudio(true);
            config.setSampleRate(RATE as isize);
            config.setChannelCount(2);
        }
        let stream = sc::SCStream::initWithFilter_configuration_delegate(sc::SCStream::alloc(), &filter, &config, Some(ProtocolObject::from_ref(&*output)));
        let add = |kind| stream.addStreamOutput_type_sampleHandlerQueue_error(ProtocolObject::from_ref(&*output), kind, Some(&queue)).map_err(|e| e.localizedDescription().to_string());
        add(sc::SCStreamOutputType::Screen)?;
        if want_sound {
            add(sc::SCStreamOutputType::Audio)?;
        }
        stream
    };
    let mic = if want_mic { Some(mic_session(&output, &queue)?) } else { None };

    let (tx, rx) = mpsc::channel::<Option<String>>();
    let started = RcBlock::new(move |error: *mut NSError| {
        let _ = tx.send(unsafe { error.as_ref() }.map(|e| e.localizedDescription().to_string()));
    });
    {
        let mut s = state();
        let generation = s.generation + 1;
        *s = State {
            rec: Some(Shared(Recorder { stream: stream.clone(), mic: mic.clone(), writer, video, audio, t0: None, last: None, _output: output, _queue: queue })),
            generation,
            started: Some(Instant::now()),
            sound: want_sound,
            mic: want_mic,
            ..State::default()
        };
    }
    unsafe { stream.startCaptureWithCompletionHandler(Some(&started)) };
    let failed = wait(rx, 30).unwrap_or_else(Some);
    if let Some(e) = failed {
        if let Some(mic) = mic {
            unsafe { mic.stopRunning() };
        }
        return Err(format!("No se pudo empezar a grabar: {e}"));
    }
    Ok(())
}

/// Termina y deja el archivo cerrado. No hace nada si no se está grabando.
pub fn stop() {
    let (rec, elapsed) = {
        let mut s = state();
        let elapsed = s.started.map_or(0.0, |t| t.elapsed().as_secs_f64());
        let rec = s.rec.take();
        s.finishing = rec.is_some() || s.finishing;
        (rec, elapsed)
    };
    let Some(Shared(mut rec)) = rec else { return };
    let result = guard(|| finish(&mut rec, elapsed));
    let mut s = state();
    s.finishing = false;
    match result {
        Ok(()) => s.done = 1,
        Err(e) => s.error = e,
    }
}

fn finish(rec: &mut Recorder, elapsed: f64) -> Result<(), String> {
    let (tx, rx) = mpsc::channel();
    let stopped = RcBlock::new(move |_error: *mut NSError| {
        let _ = tx.send(());
    });
    unsafe { rec.stream.stopCaptureWithCompletionHandler(Some(&stopped)) };
    let _ = wait(rx, 10);
    if let Some(mic) = &rec.mic {
        unsafe { mic.stopRunning() };
    }
    let Some(t0) = rec.t0 else {
        unsafe { rec.writer.cancelWriting() };
        return Err("No llegó ninguna imagen de la pantalla.".into());
    };
    // Con la pantalla quieta no llegan fotogramas: se repite el último para que el video dure lo grabado.
    if let Some(last) = rec.last.take() {
        unsafe {
            let end = t0 + elapsed;
            if end > cm::CMSampleBufferGetPresentationTimeStamp(&last).seconds() + 0.1 && rec.video.isReadyForMoreMediaData() {
                let timing = cm::CMSampleTimingInfo {
                    duration: cm::CMTime::new(1, 30),
                    presentationTimeStamp: cm::CMTime::new((end * 600.0).round() as i64, 600),
                    decodeTimeStamp: objc2_core_media::kCMTimeInvalid,
                };
                let mut copy: *mut cm::CMSampleBuffer = std::ptr::null_mut();
                if cm::CMSampleBufferCreateCopyWithNewTiming(None, &last, 1, &timing, NonNull::from(&mut copy)) == 0 {
                    if let Some(copy) = NonNull::new(copy) {
                        rec.video.appendSampleBuffer(&CFRetained::from_raw(copy));
                    }
                }
            }
        }
    }
    // El archivo puede tardar un momento en admitir la cola del audio.
    for _ in 0..40 {
        if rec.audio.as_ref().is_none_or(|(input, _)| unsafe { input.isReadyForMoreMediaData() }) {
            break;
        }
        std::thread::sleep(Duration::from_millis(50));
    }
    write_audio(rec, true)?;
    let (tx, rx) = mpsc::channel();
    let written = RcBlock::new(move || {
        let _ = tx.send(());
    });
    unsafe {
        rec.video.markAsFinished();
        if let Some((input, _)) = &rec.audio {
            input.markAsFinished();
        }
        rec.writer.finishWritingWithCompletionHandler(&written);
    }
    wait(rx, 60)?;
    if unsafe { rec.writer.status() } == av::AVAssetWriterStatus::Completed {
        Ok(())
    } else {
        Err(unsafe { rec.writer.error() }.map_or_else(|| "No se pudo cerrar la grabación.".into(), |e| e.localizedDescription().to_string()))
    }
}

/// El mismo estado que informa el grabador de Android.
pub fn status(path: &Path) -> String {
    let s = state();
    let name = if s.rec.is_some() || s.finishing {
        "recording"
    } else if !s.error.is_empty() {
        "error"
    } else if s.done > 0 {
        "done"
    } else {
        "idle"
    };
    let size = if name == "done" { std::fs::metadata(path).map(|m| m.len()).unwrap_or(0) } else { 0 };
    serde_json::json!({
        "state": name,
        "seconds": s.started.map_or(0.0, |t| t.elapsed().as_secs_f64()),
        "level": s.level,
        "size": size,
        "error": s.error,
        "sound": s.sound,
        "mic": s.mic,
    })
    .to_string()
}

pub fn discard(path: &Path) {
    stop();
    let mut s = state();
    let generation = s.generation;
    *s = State { generation, ..State::default() };
    let _ = std::fs::remove_file(path);
}
