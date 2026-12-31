# ADR 0128 — Grabar la pantalla

## Decisión

- **Mac y Windows:** `getDisplayMedia` + `MediaRecorder` en la vista web. La persona elige pantalla o ventana en el
  selector del sistema. Máximo 30 minutos.
- **Mac:** WKWebView niega la captura si la app no responde a `_webView:requestDisplayCapturePermissionForOrigin:…`,
  un método **no público** de WebKit que `wry` no implementa. `screenrec::allow_display_capture` lo añade a su delegado
  y contesta «preguntar», así que macOS sigue mostrando su propio selector. Solo macOS 13 o posterior. Apple puede
  cambiarlo; además impediría publicar en la Mac App Store.
- **Tablet Android:** el WebView no tiene `getDisplayMedia`. Grabador propio (`scripts/android/ScreenRecorder.kt`):
  MediaProjection, servicio en primer plano con aviso y botón «Detener», H.264 + AAC. Máximo 15 minutos.
- **Sonido del equipo:** Windows, si se marca «Compartir audio» en el selector (sobre todo con la pantalla completa);
  Android, el que cada app permita capturar; Mac, no: WebKit no lo entrega.
- Siempre hay un indicador en pantalla con tiempo, qué se graba, Terminar y Descartar.
- Solo una persona puede iniciarla: el comando del buscador abre la tarjeta y no graba, y el MCP de desarrollo lo
  rechaza.

No guarda datos nuevos en `.estudio`: la toma es un medio de video como cualquier otro.

## Límites

Probado con la pantalla y el micrófono simulados de Chromium, y compilado para Android y Mac. Sin probar en equipos
reales.
