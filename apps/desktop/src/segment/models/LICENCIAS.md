# Modelos incluidos en la app

Los dos son de MediaPipe (Google), con licencia Apache 2.0 según su ficha de modelo, y se usan sin modificar.
Se ejecutan en el equipo con `@mediapipe/tasks-vision` (Apache 2.0); nada sale de la app.

| Archivo           | Modelo                             | Origen (storage.googleapis.com/mediapipe-models)                                   | SHA-256                                                          |
| ----------------- | ---------------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `personas.tflite` | Selfie multiclass 256×256 (16 MB) | `image_segmenter/selfie_multiclass_256x256/float32/latest/`                        | c6748b1253a99067ef71f7e26ca71096cd449baefa8f101900ea23016507e0e0 |
| `detector.tflite` | EfficientDet-Lite0 int8 (4,6 MB)   | `object_detector/efficientdet_lite0/int8/latest/efficientdet_lite0.tflite`         | 0720bf247bd76e6594ea28fa9c6f7c5242be774818997dbbeffc4da460c723bb |

La biblioteca trae un envío de estadísticas de uso a Google; `patches/@mediapipe__tasks-vision@1.5.0.patch` lo anula.
