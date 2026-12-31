//! `estudio-voz <modelo> <idioma>`: lee PCM mono de 16 kHz (f32 LE) por la entrada y escribe las palabras en JSON.

#[path = "../../desktop/src-tauri/src/speech_core.rs"]
mod speech_core;

use std::io::Read;
use whisper_rs::{WhisperContext, WhisperContextParameters};

/// Dos minutos a 16 kHz; la interfaz manda tramos de 60 s como mucho.
const MAX_BYTES: u64 = 16_000 * 120 * 4;

fn run() -> Result<String, String> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [model, language] = args.as_slice() else {
        return Err("uso: estudio-voz <modelo> <idioma>".into());
    };
    let mut bytes = Vec::new();
    std::io::stdin()
        .take(MAX_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| format!("No se pudo leer el audio: {e}"))?;
    if bytes.len() as u64 > MAX_BYTES || bytes.len() % 4 != 0 {
        return Err("El tramo de audio no es válido.".into());
    }
    let audio: Vec<f32> = bytes.as_chunks::<4>().0.iter().map(|&b| f32::from_le_bytes(b)).collect();
    whisper_rs::install_logging_hooks();
    let context = WhisperContext::new_with_params(model, WhisperContextParameters::default())
        .map_err(|e| format!("No se pudo abrir el modelo: {e}"))?;
    let (words, language) = speech_core::transcribe(&context, &audio, language, Default::default())?;
    Ok(serde_json::json!({ "words": words, "language": language }).to_string())
}

fn main() {
    match run() {
        Ok(json) => println!("{json}"),
        Err(e) => {
            eprintln!("{e}");
            std::process::exit(1);
        }
    }
}
