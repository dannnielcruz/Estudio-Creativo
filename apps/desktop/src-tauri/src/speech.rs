//! Subtítulos automáticos: transcripción de voz **en el equipo** con whisper.cpp (ADR 0061).
//!
//! * El audio nunca sale del equipo. Lo único que se descarga es el modelo, una vez, desde una
//!   dirección fija y verificado con SHA-256 antes de usarlo.
//! * La interfaz envía tramos de audio (PCM mono de 16 kHz en `f32`) y recibe palabras con tiempos.
//! * Los trabajos pesados van fuera del hilo de la interfaz y se pueden cancelar.

use std::io::Write;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use serde::Serialize;
use sha2::{Digest, Sha256};
use tauri::ipc::{Channel, InvokeBody, Request};
use tauri::{AppHandle, Manager, State};
use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

const BASE_URL: &str = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/";
const RATE: usize = 16_000;
/// Tope de un tramo (la interfaz manda como mucho 60 s).
const MAX_SAMPLES: usize = RATE * 120;

pub struct Model {
    pub id: &'static str,
    pub file: &'static str,
    pub bytes: u64,
    pub sha256: &'static str,
}

pub const MODELS: &[Model] = &[
    Model { id: "base", file: "ggml-base-q5_1.bin", bytes: 59_707_625, sha256: "422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898" },
    Model { id: "small", file: "ggml-small-q5_1.bin", bytes: 190_085_487, sha256: "ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb" },
    Model { id: "turbo", file: "ggml-large-v3-turbo-q5_0.bin", bytes: 574_041_195, sha256: "394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2" },
];

#[derive(Default)]
pub struct Speech {
    cancel_download: AtomicBool,
    cancel_run: Arc<AtomicBool>,
    loaded: Mutex<Option<(&'static str, Arc<WhisperContext>)>>,
}

#[derive(Serialize)]
pub struct ModelState {
    id: &'static str,
    bytes: u64,
    downloaded: bool,
}

#[derive(Serialize, Debug)]
pub struct Word {
    pub start: f64,
    pub end: f64,
    pub text: String,
}

#[derive(Serialize)]
pub struct Transcript {
    words: Vec<Word>,
    language: String,
}

fn model(id: &str) -> Result<&'static Model, String> {
    MODELS.iter().find(|m| m.id == id).ok_or_else(|| "Modelo de voz desconocido.".into())
}

fn dir(app: &AppHandle) -> Result<PathBuf, String> {
    let d = app.path().app_local_data_dir().map_err(|e| format!("No hay carpeta de datos: {e}"))?.join("modelos-voz");
    std::fs::create_dir_all(&d).map_err(|e| format!("No se pudo crear la carpeta del modelo: {e}"))?;
    Ok(d)
}

#[tauri::command]
pub fn speech_models(app: AppHandle) -> Result<Vec<ModelState>, String> {
    let d = dir(&app)?;
    Ok(MODELS
        .iter()
        .map(|m| ModelState {
            id: m.id,
            bytes: m.bytes,
            downloaded: std::fs::metadata(d.join(m.file)).map(|f| f.len() == m.bytes).unwrap_or(false),
        })
        .collect())
}

#[tauri::command]
pub async fn speech_download(app: AppHandle, speech: State<'_, Speech>, id: String, progress: Channel<u64>) -> Result<(), String> {
    let m = model(&id)?;
    speech.cancel_download.store(false, Ordering::SeqCst);
    let d = dir(&app)?;
    let part = d.join(format!("{}.part", m.file));
    let result = fetch(m, &part, &speech.cancel_download, &progress).await;
    match result {
        Ok(()) => std::fs::rename(&part, d.join(m.file)).map_err(|e| format!("No se pudo guardar el modelo: {e}")),
        Err(e) => {
            let _ = std::fs::remove_file(&part);
            Err(e)
        }
    }
}

async fn fetch(m: &Model, part: &PathBuf, cancel: &AtomicBool, progress: &Channel<u64>) -> Result<(), String> {
    let net = |e: reqwest::Error| format!("No se pudo descargar el modelo. Revisa tu conexión. ({e})");
    let client = reqwest::Client::builder().connect_timeout(std::time::Duration::from_secs(20)).build().map_err(net)?;
    let mut res = client.get(format!("{BASE_URL}{}", m.file)).send().await.map_err(net)?.error_for_status().map_err(net)?;
    let mut file = std::fs::File::create(part).map_err(|e| format!("No se pudo crear el archivo del modelo: {e}"))?;
    let (mut hash, mut got, mut told) = (Sha256::new(), 0u64, 0u64);
    while let Some(chunk) = res.chunk().await.map_err(net)? {
        if cancel.load(Ordering::SeqCst) {
            return Err("cancelado".into());
        }
        got += chunk.len() as u64;
        if got > m.bytes {
            return Err("El archivo descargado no es el esperado.".into());
        }
        hash.update(&chunk);
        file.write_all(&chunk).map_err(|e| format!("No se pudo escribir el modelo (¿falta espacio?): {e}"))?;
        if got - told >= 1 << 20 || got == m.bytes {
            told = got;
            let _ = progress.send(got);
        }
    }
    let sum: String = hash.finalize().iter().map(|b| format!("{b:02x}")).collect();
    if got != m.bytes || sum != m.sha256 {
        return Err("La descarga llegó incompleta o dañada. Inténtalo de nuevo.".into());
    }
    Ok(())
}

#[tauri::command]
pub fn speech_cancel(speech: State<'_, Speech>) {
    speech.cancel_download.store(true, Ordering::SeqCst);
    speech.cancel_run.store(true, Ordering::SeqCst);
}

/// Libera el modelo de la memoria (al terminar un trabajo).
#[tauri::command]
pub fn speech_release(speech: State<'_, Speech>) {
    if let Ok(mut l) = speech.loaded.lock() {
        *l = None;
    }
}

#[tauri::command]
pub fn speech_delete(app: AppHandle, speech: State<'_, Speech>, id: String) -> Result<(), String> {
    let m = model(&id)?;
    speech_release(speech);
    match std::fs::remove_file(dir(&app)?.join(m.file)) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(format!("No se pudo borrar el modelo: {e}")),
    }
}

/// Convierte el cuerpo binario (f32 little-endian) en muestras.
pub fn samples(bytes: &[u8]) -> Result<Vec<f32>, String> {
    if !bytes.len().is_multiple_of(4) || bytes.len() / 4 > MAX_SAMPLES || bytes.is_empty() {
        return Err("Audio no válido.".into());
    }
    Ok(bytes.chunks_exact(4).map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]])).collect())
}

/// Quita marcas que no son palabras habladas («[MÚSICA]», «(risas)», «♪»).
pub fn clean_word(s: &str) -> Option<String> {
    let t = s.trim();
    let marker = (t.starts_with('[') || t.starts_with('(')) || (t.ends_with(']') || t.ends_with(')'));
    if t.is_empty() || marker || t.chars().all(|c| !c.is_alphanumeric()) {
        return None;
    }
    Some(t.to_string())
}

/// Transcribe un tramo. `language` = código ISO («es», «en») o «auto».
pub fn transcribe(ctx: &WhisperContext, audio: &[f32], language: &str, cancel: Arc<AtomicBool>) -> Result<(Vec<Word>, String), String> {
    let fail = |e: whisper_rs::WhisperError| format!("No se pudo transcribir: {e}");
    let mut state = ctx.create_state().map_err(fail)?;
    let mut p = FullParams::new(SamplingStrategy::Greedy { best_of: 1 });
    let threads = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4);
    p.set_n_threads(threads.saturating_sub(1).clamp(1, if cfg!(mobile) { 4 } else { 8 }) as i32);
    p.set_language(Some(language));
    p.set_translate(false);
    p.set_no_context(true);
    p.set_suppress_blank(true);
    p.set_suppress_nst(true);
    // Una palabra por segmento, con sus tiempos.
    p.set_token_timestamps(true);
    p.set_split_on_word(true);
    p.set_max_len(1);
    p.set_print_special(false);
    p.set_print_progress(false);
    p.set_print_realtime(false);
    p.set_print_timestamps(false);
    // `F` debe ser el propio `Box<dyn …>`: con un cierre suelto, whisper-rs 0.16 interpreta mal el puntero.
    let stop = cancel.clone();
    let abort: Box<dyn FnMut() -> bool> = Box::new(move || stop.load(Ordering::SeqCst));
    p.set_abort_callback_safe::<_, Box<dyn FnMut() -> bool>>(Some(abort));
    // whisper.cpp ignora tramos de menos de 1 s: se rellenan con silencio.
    let mut padded;
    let audio = if audio.len() < RATE + RATE / 10 {
        padded = audio.to_vec();
        padded.resize(RATE + RATE / 10, 0.0);
        &padded[..]
    } else {
        audio
    };
    let run = state.full(p, audio);
    if cancel.load(Ordering::SeqCst) {
        return Err("cancelado".into());
    }
    run.map_err(fail)?;
    let mut words = Vec::new();
    for seg in state.as_iter() {
        if seg.no_speech_probability() > 0.8 {
            continue;
        }
        if let Some(text) = clean_word(&seg.to_str_lossy().map_err(fail)?) {
            words.push(Word { start: seg.start_timestamp() as f64 / 100.0, end: seg.end_timestamp() as f64 / 100.0, text });
        }
    }
    let detected = whisper_rs::get_lang_str(state.full_lang_id_from_state()).unwrap_or(language).to_string();
    Ok((words, detected))
}

#[tauri::command]
pub async fn speech_transcribe(app: AppHandle, speech: State<'_, Speech>, request: Request<'_>) -> Result<Transcript, String> {
    let header = |k: &str| request.headers().get(k).and_then(|v| v.to_str().ok()).unwrap_or("").to_string();
    let m = model(&header("x-model"))?;
    let language = header("x-lang");
    if language != "auto" && whisper_rs::get_lang_id(&language).is_none() {
        return Err("Idioma no disponible.".into());
    }
    let InvokeBody::Raw(body) = request.body() else { return Err("Audio no válido.".into()) };
    let audio = samples(body)?;
    let path = dir(&app)?.join(m.file);
    let cancel = speech.cancel_run.clone();
    if header("x-first") == "1" {
        cancel.store(false, Ordering::SeqCst);
    }
    let cached = speech.loaded.lock().map_err(|_| "Error interno.")?.clone();
    let cached = cached.filter(|(id, _)| *id == m.id).map(|(_, c)| c);
    let (ctx, words, language) = tauri::async_runtime::spawn_blocking(move || {
        let ctx = match cached {
            Some(c) => c,
            None => {
                if !path.is_file() {
                    return Err("Falta descargar el modelo de voz.".to_string());
                }
                Arc::new(
                    WhisperContext::new_with_params(&path, WhisperContextParameters::default())
                        .map_err(|e| format!("No se pudo abrir el modelo (bórralo y vuelve a descargarlo): {e}"))?,
                )
            }
        };
        let (words, language) = transcribe(&ctx, &audio, &language, cancel)?;
        Ok((ctx, words, language))
    })
    .await
    .map_err(|e| format!("La transcripción se detuvo: {e}"))??;
    *speech.loaded.lock().map_err(|_| "Error interno.")? = Some((m.id, ctx));
    Ok(Transcript { words, language })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn audio_y_palabras() {
        assert_eq!(samples(&1.5f32.to_le_bytes()).unwrap(), vec![1.5]);
        assert!(samples(&[0, 1, 2]).is_err());
        assert!(samples(&[]).is_err());
        assert_eq!(clean_word(" hola,"), Some("hola,".into()));
        assert_eq!(clean_word(" [Música]"), None);
        assert_eq!(clean_word("♪"), None);
        assert!(model("x").is_err());
    }

    /// Motor real: `ESTUDIO_VOZ_MODELO=ruta.bin ESTUDIO_VOZ_PCM=audio.f32 cargo test motor -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn motor_real() {
        let path = std::env::var("ESTUDIO_VOZ_MODELO").unwrap();
        let pcm = samples(&std::fs::read(std::env::var("ESTUDIO_VOZ_PCM").unwrap()).unwrap()).unwrap();
        let ctx = WhisperContext::new_with_params(&path, WhisperContextParameters::default()).unwrap();
        let t = std::time::Instant::now();
        let (words, lang) = transcribe(&ctx, &pcm, "auto", Arc::default()).unwrap();
        println!("{lang} {:.1}s de audio en {:?}", pcm.len() as f32 / RATE as f32, t.elapsed());
        for w in &words {
            println!("{:6.2} {:6.2} {}", w.start, w.end, w.text);
        }
        let stop = Arc::new(AtomicBool::new(true));
        assert!(transcribe(&ctx, &pcm, "auto", stop).is_err());
    }
}
