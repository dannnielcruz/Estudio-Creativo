# ADR 0104 — Publicar en redes desde la tablet

## Decisión

Lo de [ADR 0067](0067-publicar-en-redes.md) vale también en Android. Los permisos se guardan cifrados con una llave de
Android Keystore (`CloudAuth.kt`, el mismo almacén que la nube), el navegador lo abre el sistema y los archivos grandes
viajan por trozos (`ipc_body`). La confirmación antes de cada envío no cambia. La versión web sigue sin publicar.

## Sin verificar

En una tablet real y con cuentas reales: el inicio de sesión de YouTube (volver del navegador a la app) y la subida de
un video largo con la app en segundo plano. Si se corta, el registro de envíos pregunta antes de repetir.
