# ADR 0040 — Foto: enderezar al recortar

**Estado:** aceptada (2026-12-19)

## Contexto

Photoshop, Lightroom, Affinity y Snapseed permiten enderezar el horizonte al recortar. Estudio solo recortaba en horizontal y vertical (matriz `docs/paridad.md`, bloque R2).

## Decisión

- La herramienta Recortar tiene un campo **Enderezar** (−45° a 45°). Al escribirlo se previsualiza girando el contenido alrededor del centro del recorte, y al aplicar (↵) se recorta en el mismo paso de historial («Recortar y enderezar»). Cancelar, Esc o cambiar de herramienta restauran el documento.
- Es no destructivo hasta recortar: las capas de pintura usan su `rotation` (ADR 0014) y los trazados cambian su geometría. **Texto y formas simples no se enderezan** (se avisa); conviértelos antes si hace falta. No cambia el formato `.estudio`.
- Comando del buscador «Enderezar horizonte al recortar» (abre Recortar con el lienzo entero).

## Consecuencias

- No hay herramienta de «trazar una línea sobre el horizonte» (Regla de Photoshop) ni cuadrícula de ayuda al girar; se escribe el ángulo a mano. La esquina vacía que deja el giro no se rellena (sí se puede recortar más dentro).
