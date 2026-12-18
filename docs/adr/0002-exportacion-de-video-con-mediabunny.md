# ADR 0002 — Una sola librería de exportación de video: mediabunny

- Estado: aceptada (2026-12-17)
- Contexto: Video usaba `mediabunny`; Motion usaba `mp4-muxer` + `webm-muxer`. Dos pilas para lo mismo.

## Decisión

Se conserva **mediabunny** y se eliminan `mp4-muxer` y `webm-muxer`.

## Justificación

- `mp4-muxer`/`webm-muxer` están **deprecadas por su autor**, que recomienda mediabunny como sucesora.
- mediabunny negocia el códec por nosotros (`getFirstEncodableVideoCodec`), lo que sustituye la lista manual de cadenas `avc1.*`/`vp09.*` y el uso directo de `VideoEncoder` en Motion.
- Soporta audio (AAC/Opus) y mezclado de pistas, que Video ya necesita y Motion necesitará; las dos muxers solo escriben video.
- Una API (`Output`, `CanvasSource`, `BufferTarget`) para MP4 y WebM; menos código propio y un solo lugar donde arreglar.
- Sin dependencias nativas: igual en Mac y Windows.

## Verificación

Exportación MP4 y WebM de Motion probada en Chromium (Playwright) tras la migración; Video sigue igual.
