# ADR 0128 — Grabar la pantalla

## Decisión

- **Windows:** `getDisplayMedia` + `MediaRecorder` en la vista web. La persona elige pantalla o ventana en el
  selector del sistema. Máximo 30 minutos.
- **Mac:** grabador propio con ScreenCaptureKit (`src-tauri/src/screenrec/mac.rs`), la vía oficial de Apple. macOS 13
  o posterior; en uno anterior la tarjeta lo dice. La persona elige pantalla o ventana en la tarjeta. Pide el permiso
  «Grabación de pantalla y audio del sistema» (tras darlo hay que reabrir la app) y, si se graba la voz, el del
  micrófono. El micrófono (AVCapture, el del sistema) y el sonido del equipo se suman en una pista (`mix.rs`). MP4
  H.264 + AAC. Máximo 30 minutos. El framework va en enlace débil porque la app abre desde macOS 11.
  Se descartó `getDisplayMedia`: en WKWebView exige un método no público de WebKit y no entrega el sonido.
- **Tablet Android:** el WebView no tiene `getDisplayMedia`. Grabador propio (`scripts/android/ScreenRecorder.kt`):
  MediaProjection, servicio en primer plano con aviso y botón «Detener», H.264 + AAC. Máximo 15 minutos.
- **Sonido del equipo:** Windows, si se marca «Compartir audio» en el selector (sobre todo con la pantalla completa);
  Android, el que cada app permita capturar; Mac, todo lo que suene (macOS 13+).
- Siempre hay un indicador en pantalla con tiempo, qué se graba, Terminar y Descartar.
- Solo una persona puede iniciarla: el comando del buscador abre la tarjeta y no graba, y el MCP de desarrollo lo
  rechaza.

No guarda datos nuevos en `.estudio`: la toma es un medio de video como cualquier otro.

## Límites

Probado con la pantalla y el micrófono simulados de Chromium, y compilado para Android y Mac. Sin probar en equipos
reales.
