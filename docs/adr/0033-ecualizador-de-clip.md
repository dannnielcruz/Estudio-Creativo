# ADR 0033 — Video: ecualizador y balance por clip

**Estado:** aceptada (2026-12-18)

## Contexto

Premiere, Final Cut, DaVinci Resolve y CapCut permiten ecualizar y panear el audio de cada clip. Estudio solo tenía volumen y fundidos (matriz `docs/paridad.md`, bloque W2).

## Decisión

- `VClip.audioFx?: { low, mid, high, pan }`: tres bandas en dB (−12..12; graves 200 Hz shelf, medios 1 kHz campana, agudos 4 kHz shelf) y balance −1..1. El valor neutro no se guarda. Sube el `.estudio` a **v28**.
- Una sola cadena de WebAudio (`video/audioFx.ts`) para la vista previa y la exportación (`OfflineAudioContext`), así suena igual al reproducir y al exportar.
- Los controles viven en la sección Audio del inspector.

## Consecuencias

- No hay compresor, reducción de ruido, medidor ni envolvente de ganancia por fotogramas (pendientes de W2), ni rampas de velocidad ni scopes.
- Los parámetros no son animables todavía.
