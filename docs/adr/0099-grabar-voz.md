# ADR 0099 — Grabar voz en Video

## Decisión

`getUserMedia` + `MediaRecorder` en la vista web; la toma se convierte a WAV mono para que suene igual en Mac, Windows
y tablet, entra en Medios y queda en una pista de voz donde estaba el cabezal, en un solo paso de deshacer.

Permisos:

- Mac: `NSMicrophoneUsageDescription` en `Info.plist` y `com.apple.security.device.audio-input` en `Entitlements.plist`.
- Tablet: `RECORD_AUDIO` y `MODIFY_AUDIO_SETTINGS` en el manifiesto (`scripts/android/setup.sh`); el WebView de Tauri
  pide el permiso.
- Windows: WebView2 pregunta por sí mismo.

## Límites

Probado con el micrófono simulado de Chromium. El permiso no se ha probado en Mac, Windows ni tablet reales. Máximo
30 minutos por toma.
