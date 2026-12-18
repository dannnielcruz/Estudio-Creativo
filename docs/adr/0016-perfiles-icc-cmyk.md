# ADR 0016 — Perfiles ICC CMYK cargados por la persona usuaria

**Estado:** aceptada (2026-12-18)

## Contexto

La prueba de color y el TIFF CMYK usaban una aproximación sin perfil. Una imprenta pide un perfil concreto (FOGRA39, SWOP…), y esos perfiles tienen licencias propias que no podemos redistribuir.

## Decisión

- Dependencia `lcms-wasm` (MIT; LittleCMS compilado a WASM, ~580 KB, se carga solo al usar color).
- La persona carga su `.icc` CMYK (Editar → Cargar perfil CMYK). Se valida que sea CMYK y convierta desde sRGB; se guarda en IndexedDB de este equipo (no en el `.estudio`) y se restaura al arrancar.
- Con perfil: prueba de color (sRGB → CMYK → sRGB), lectura CMYK y TIFF CMYK usan LittleCMS con intención relativa y compensación de punto negro; el TIFF incrusta el perfil (etiqueta 34675). Sin perfil: aproximación de `cmyk.ts`.
- Las pruebas usan un perfil sintético generado en `e2e/synthetic-icc.ts`; no hay perfiles reales en el repositorio.

## Consecuencias

- El perfil es preferencia del equipo, no del proyecto: abrir el mismo `.estudio` en otro equipo sin el perfil vuelve a la aproximación.
- PDF/X y un modo de documento CMYK quedan para bloques siguientes.
