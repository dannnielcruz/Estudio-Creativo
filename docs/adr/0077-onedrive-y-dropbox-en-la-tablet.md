# ADR 0077: OneDrive y Dropbox en la tablet

Fecha: 2026-12-29 · Estado: aceptado

## Contexto

Google obliga en Android a usar su propia autorización (ADR 0074). Microsoft y Dropbox sí admiten que una app pública abra el navegador del sistema y reciba la respuesta en `localhost`.

## Decisión

- El mismo flujo OAuth + PKCE del escritorio: `CloudAuth.kt` abre el navegador y la app escucha en `127.0.0.1:53682–53685`. No hace falta registrar nada nuevo en los proveedores.
- El permiso duradero se cifra con AES-GCM y una llave de Android Keystore, y se guarda en las preferencias privadas de la app (`cuentas_nube`). Si la llave no está (copia restaurada en otro equipo), se pide volver a conectar.
- El trabajo de publicación del APK recibe `ESTUDIO_MICROSOFT_CLIENT_ID` y `ESTUDIO_DROPBOX_CLIENT_ID`.

## Consecuencias

- Al terminar de iniciar sesión hay que volver a la app a mano.
- Mientras el navegador está delante, Android debe mantener viva la app para recibir la respuesta. Es lo habitual, pero **falta probarlo en la tablet real**, igual que Keystore.
