# ADR 0044 — Video: compresor y medidor de nivel del clip

**Estado:** aceptada (2026-12-19)

## Contexto

Premiere, Resolve, Final Cut y CapCut traen compresor de dinámica y medidor de nivel por clip. Estudio solo tenía ecualizador de tres bandas y balance (ADR 0033), así que una voz con picos no se podía nivelar (matriz `docs/paridad.md`, bloque W2).

## Decisión

- `ClipAudioFx` gana `comp` (0..1). Un solo mando: `compressorParams` traduce la cantidad a umbral (−6 a −36 dB), relación (1:1 a 12:1), rodilla, ataque, relevo y ganancia de compensación (hasta +8 dB). 0 deja el compresor en paso libre.
- La cadena es graves → medios → agudos → compresor → compensación → balance, la misma en la vista previa (Web Audio en vivo) y en la exportación (contexto sin conexión).
- Medidor de nivel de pico en el inspector del clip (analizador al final de la cadena, solo mientras suena). No es un medidor de sonoridad (LUFS).
- `.estudio` sube a **v32**: un lector antiguo ignora `comp`.
- Comando del buscador «Compresor y medidor de nivel del clip».

## Consecuencias

- Un mando no sustituye el control fino (umbral, relación, ataque). Se puede ampliar con un modo avanzado sin romper el formato.
- Sigue pendiente: scopes de video (forma de onda, vectorscopio), rampas de velocidad, reducción de ruido y medidor de sonoridad. La envolvente de volumen y otros huecos de Video los lleva el hilo de huecos diarios.
