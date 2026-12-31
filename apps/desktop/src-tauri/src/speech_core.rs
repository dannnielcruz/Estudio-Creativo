//! Transcripción con whisper.cpp, sin nada de Tauri: la usan la app y `apps/estudio-voz` (paquete de copia).

use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use whisper_rs::{FullParams, SamplingStrategy, WhisperContext};

pub const RATE: usize = 16_000;

#[derive(Serialize, Debug)]
pub struct Word {
    pub start: f64,
    pub end: f64,
    pub text: String,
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
    p.set_n_threads(threads.saturating_sub(1).clamp(1, if cfg!(any(target_os = "android", target_os = "ios")) { 4 } else { 8 }) as i32);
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
