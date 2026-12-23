# ADR 0061: Subtítulos automáticos en el equipo (Whisper)

- Estado: aceptada
- Fecha: 2026-12-23
- Complementa la [ADR 0021](0021-subtitulos-srt.md)

## Contexto

Dani quiere que la app subtitule sola cualquier video y que se pueda corregir o escribir a mano. Debe funcionar en Mac,
Windows y la tablet Android, sin costo por uso y sin subir el video.

## Decisión

- **Motor:** whisper.cpp (MIT) compilado dentro de la app con `whisper-rs`, con los modelos Whisper (MIT) en formato
  GGML cuantizado: Rápido (`base`), Equilibrado (`small`, por defecto) y Preciso (`large-v3-turbo`).
- **Descarga:** una sola vez por modelo, desde `huggingface.co/ggerganov/whisper.cpp`, hecha por Rust (la CSP sigue sin
  dominios externos), con tamaño a la vista, progreso, cancelar, borrar y verificación SHA-256.
- **Audio:** la interfaz mezcla la línea de tiempo por tramos de hasta 60 s a 16 kHz mono (cortes, velocidad, curvas e
  inversión ya aplicados), corta en la pausa más callada y manda cada tramo a Rust. Los tiempos que vuelven son de la
  línea de tiempo y se ajustan al fotograma.
- **Resultado:** clips de título en una pista `subtitles` (sin cambios de modelo ni de versión de `.estudio`). Máximo dos
  líneas y 6 s por subtítulo. Los tiempos por palabra no se guardan.

## Alternativas

- _Whisper en el navegador (transformers.js / ONNX en WASM o WebGPU):_ un solo código probable en Chromium, pero sin
  WebGPU fiable en las tres ventanas web y con WASM de un hilo es demasiado lento en la tablet.
- _APIs de pago o voz del sistema:_ cuestan, suben el audio o no existen igual en las tres plataformas.

## Consecuencias

- Compilar la app exige CMake, un compilador de C++ y libclang. `GGML_NATIVE=OFF` (en `src-tauri/.cargo/config.toml`)
  evita instaladores ajustados al procesador de quien compila. macOS mínimo: 11.0.
- En Mac usa la GPU (Metal); en Windows y Android, el procesador.
- En la versión web no hay motor: se escribe o se importa.
