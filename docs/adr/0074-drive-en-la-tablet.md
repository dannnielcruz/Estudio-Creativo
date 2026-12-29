# ADR 0074: Google Drive en la tablet con la autorización de Android

Fecha: 2026-12-29 · Estado: aceptado

## Contexto

En Mac y Windows se conecta Google Drive con OAuth + PKCE: navegador del sistema y redirección a `127.0.0.1`. Google ya no admite en Android ni esa redirección local ni los esquemas propios, y prohíbe iniciar sesión dentro de un WebView. Además, la tablet no tiene llavero nativo en nuestra app (`keyring` queda en memoria).

## Decisión

Usar `AuthorizationClient` de Google Play Services (`scripts/android/DriveAuth.kt`), llamado desde Rust por JNI (`google_native.rs`).

- Google reconoce la app por el **paquete** `app.estudiocreativo.desktop` y la **huella SHA-1 de la llave de publicación**. Hay un cliente OAuth de tipo Android en el mismo proyecto de Google; su identificador no va en la app y no hay secretos ni variables nuevas.
- Mismos permisos que en escritorio (`drive.readonly`, `drive.file`). Si falta alguno, no se conecta.
- La app **no guarda ningún permiso**: en `cuentas.json` solo quedan el correo y un identificador. El token de acceso vive en memoria de Rust (máx. 5 min antes de pedir otro) y nunca llega a la interfaz.
- **Desconectar** quita la cuenta y olvida el token en caché. No usa `revokeAccess`, porque revocaría también la sesión de la Mac y la de Windows (mismo proyecto). Para retirar el permiso del todo: cuenta de Google → Seguridad → Conexiones de terceros.
- El selector de archivos de Android no cambia.

## Consecuencias

- Requiere Google Play Services. Esta vía es solo para Google Drive; OneDrive y Dropbox en la tablet se describen en el ADR 0077.
- Un APK firmado con otra llave (depuración o local) no puede conectar: Google responde «error 10».
- En Android el cuerpo binario de un comando llega como lista JSON (`body_bytes`): guardar un proyecto muy grande en Drive usa bastante más memoria que en escritorio.
