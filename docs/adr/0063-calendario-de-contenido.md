# ADR 0063: el calendario usa las mismas publicaciones del perfil

## Decisión

- No hay un modelo aparte. Cada entrada del calendario es una publicación de `content.profile.posts` con `network`, `at` (hora local, sin zona), `status` y `remind`. Programar un borrador reutiliza la publicación que ya lo representa.
- El texto de un carrusel vive en el carrusel; fotos y reels guardan `caption` y `hashtags` en la publicación.
- Recordatorio dentro de la app (tono y aviso) solo con Estudio y el proyecto abiertos. Para la app cerrada se exporta un `.ics` (con alarma) que avisa el calendario del sistema.
- «Exportar paquete para publicar»: `.zip` con imágenes, `caption.txt`, `publicacion.txt` y, con fecha, `recordatorio.ics`.
- Sin publicación automática ni conexión con redes. Sigue en `.estudio` v37 (sin publicar todavía).

## Por qué no notificaciones nativas todavía

Con la app cerrada harían falta notificaciones programadas del sistema. El complemento de Tauri solo las programa en Android (no en Mac ni Windows) y no se puede probar sin la tablet ni sin compilar el APK. Queda como mejora posible.
