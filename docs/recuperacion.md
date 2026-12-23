# Fallos y recuperación

## Qué pasa si algo falla

| Fallo                                              | Qué se ve                                        | Qué se pierde                                                                                                                         |
| -------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| Un modo falla al dibujarse                         | Aviso en lugar del modo; la barra superior sigue | Nada. «Volver a intentar» conserva el historial de deshacer                                                                           |
| Falla toda la interfaz                             | Aviso a pantalla completa                        | Nada, el proyecto sigue en memoria y se guarda                                                                                        |
| macOS cierra el proceso de la interfaz (WKWebView) | La app se recarga y reabre el proyecto           | Como mucho los últimos cambios sin autoguardar (3 s sin tocar nada, 15 s como máximo, o el trazo en curso) y el historial de deshacer |

En Windows y Android la caída del proceso web no tiene aviso desde Tauri y no está cubierta.

Si la app se recupera dos veces en dos minutos, la tercera vez se queda en Inicio para no repetir el fallo en bucle.

## Informe de fallos

Los últimos 20 fallos se guardan en `localStorage` (`estudio.errores.v1`): hora, mensaje, traza, modo, herramienta, tamaño del lienzo y número de capas. Sin nombres ni contenido del proyecto. Nada se envía por internet; el botón «Guardar informe del fallo» del aviso lo escribe en un archivo de texto.

Código: `apps/desktop/src/recovery/` y `apps/desktop/src-tauri/src/webcrash.rs`.
