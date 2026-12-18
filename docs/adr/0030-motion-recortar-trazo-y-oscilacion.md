# ADR 0030 — Motion: recortar trazo y oscilación

**Estado:** aceptada (2026-12-18)

## Contexto

After Effects, Apple Motion, Rive y Jitter comparten «Trim Paths» (animar cuánto del trazo se ve) y la oscilación aleatoria (`wiggle`). Eran los dos efectos de uso diario que faltaban (matriz `docs/paridad.md`, bloque A1).

## Decisión

- Seis propiedades animables nuevas, con el mismo modelo de fotogramas clave que el resto: `wiggleX`, `wiggleY` (px), `wiggleRot` (°), `wiggleSpeed` (Hz, por defecto 2), y `trimStart`, `trimEnd` (%, 0 y 100). Sube el `.estudio` a **v25**.
- La oscilación es ruido de valor suave y determinista (semilla = id de capa), sumado al desplazamiento y al giro en `resolveOne`: la vista previa y cualquier exportación dan el mismo fotograma.
- Recortar trazo solo aplica a capas de trazado (`path`). Se calcula al dibujar: el trazado se aplana y se corta entre las fracciones de longitud de cada subtrazado a la vez; el relleno se dibuja entero y el trazo recortado encima.
- Lottie no los exporta: el exportador avisa. GIF, APNG, MP4 y WebM dibujan con `renderMotionFrame` y sí los incluyen.

## Consecuencias

- El tramo recortado es una polilínea (no conserva las manijas Bézier), con tolerancia de 0.2 px.
- La oscilación no tiene amplitud decreciente ni bucle perfecto; el bucle se puede añadir como propiedad extra sin tocar lo existente.
