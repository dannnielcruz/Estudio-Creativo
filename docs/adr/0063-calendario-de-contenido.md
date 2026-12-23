# ADR 0063: el calendario usa las mismas publicaciones del perfil

## Decisión

- No hay un modelo aparte. Cada entrada del calendario es una publicación de `content.profile.posts` con `network`, `at` (hora local, sin zona), `status` y `remind`. Programar un borrador reutiliza la publicación que ya lo representa.
- El texto de un carrusel vive en el carrusel; fotos y reels guardan `caption` y `hashtags` en la publicación.
- Recordatorio: tono y aviso dentro de la app. Notificaciones del sistema con `tauri-plugin-notification` (2.8.1): en Mac y Windows solo se muestran al momento (el complemento no programa en escritorio), así que se envían si la ventana está en segundo plano; en Android se programan (`Schedule.at`, `allowWhileIdle`) y suenan con la app cerrada, sin permiso de alarma exacta, por lo que pueden atrasarse unos minutos. Para Mac y Windows cerrados queda el `.ics`.
- Android pide el permiso de notificaciones la primera vez que hay algo que programar. Se reprograma al editar un proyecto abierto en ese equipo.
- «Exportar paquete para publicar»: `.zip` con imágenes, `caption.txt`, `publicacion.txt` y, con fecha, `recordatorio.ics`.
- Sin publicación automática ni conexión con redes. Sigue en `.estudio` v37 (sin publicar todavía).
