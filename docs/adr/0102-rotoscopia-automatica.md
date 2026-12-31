# ADR 0102: rotoscopía automática de personas

Fecha: 2026-12-31. Estado: aceptada. Sin cambio de `.estudio`.

## Contexto

La rotoscopía (ADR 0096) era solo a mano. Hacía falta un modelo gratuito, local, con licencia que permita incluirlo, que quepa en 8 GB y en la tablet, compartido con «seleccionar persona» de Revelado.

## Decisión

MediaPipe (Apache 2.0): EfficientDet-Lite0 encuentra a la persona y «selfie multiclass» la recorta dentro de ese recuadro (`apps/desktop/src/segment/person.ts`; fichas y huellas en `models/LICENCIAS.md`). En fotos de prueba dio bordes más limpios que PP-MobileSeg y DeepLab. La máscara de cada 0,25 s se convierte en el mismo polígono de la rotoscopía manual (48 vértices, claves aligeradas), así se corrige vértice por vértice. La biblioteca trae un envío de estadísticas a Google: un parche de pnpm lo anula y la CSP de la app tampoco lo deja salir. Los instaladores crecen unos 35 MB.

## Límites

Un solo contorno: con varias personas recorta la principal; no hay huecos (entre brazo y cuerpo) y el pelo suelto queda aproximado. Corre en CPU: en el contenedor de pruebas, unos 2 minutos por minuto de video.
