# ADR 0106: selección automática en Revelado y preajustes de Lightroom (.estudio v58)

## Contexto

Revelado tenía ajustes locales a mano (degradado, radial, pincel). Faltaba seleccionar el cielo o una persona de un
toque e importar los preajustes .xmp que la gente ya tiene. Todo debe ser gratis, local y funcionar en 8 GB y en la
tablet.

## Decisión

- **Modelos incluidos en la app.** Cielo: PP-MobileSeg-Base ADE20K (Apache 2.0, 24 MB) con `onnxruntime-web` (MIT)
  en un Web Worker. Personas: el detector y segmentador de MediaPipe (Apache 2.0) de `segment/person.ts`, el mismo de
  Video. Ninguna foto sale del equipo.
- **La máscara se guarda** en el ajuste local (`kind: "mask"`, `subject`, `mask: {w, h, rle}`), de 1024 px de lado
  como mucho y pegada a los bordes con un filtro guiado. Así se ve y exporta igual en cualquier equipo sin volver a
  calcularla. `.estudio` v58.
- **Preajustes .xmp**: se traduce lo equivalente (luz, color, mezclador, curvas, gradación de sombras y luces,
  detalle, viñeta). Un preajuste importado solo cambia lo que trae (`DevelopPreset.keys`). Lo que no tiene
  equivalente se lista al importar.

## Consecuencias

- La máscara no se mueve sola si después se recorta o voltea la foto (igual que degradado y radial).
- Sincronizar ajustes a otras fotos no copia máscaras.
- El instalador crece unos 45 MB por los dos modelos, sin contar los motores WebAssembly.
- Lightroom calcula distinto: el resultado de un preajuste se parece, no es idéntico. La temperatura en kelvin (RAW) es
  aproximada.
