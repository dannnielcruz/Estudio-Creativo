# ADR 0058 — Actualización automática en Android

**Estado:** aceptada (2026-12-19)

## Contexto

En Mac y Windows la app se actualiza sola con el plugin `updater` de Tauri (`latest.json` en el repo público de releases). Ese plugin no existe en Android, y el APK era solo de depuración, instalado a mano.

## Decisión

- **Mismo release, mismo repo público.** `release.yml` suma un trabajo `android` (Linux, ≈ 20 min, ≈ US$0,15) que compila un APK **firmado con la llave de Dani** (secretos `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`) y sube al release `estudio-creativo-android.apk` y `android-latest.json` (`version`, `url`, `sha256`, `notes`). Sin los secretos el trabajo se omite sin romper Mac/Windows.
- **Rust hace toda la red** (CSP sin dominios): `app_update_check` (compara con la versión instalada), `app_update_download` (descarga con progreso y **verifica el SHA-256**) y `app_update_install`. Sin tokens en la app; el repo de código sigue privado. El repositorio se fija al compilar con `ESTUDIO_RELEASES_REPO`.
- **Instalación con `PackageInstaller`** (`scripts/android/ApkInstaller.kt`, copiado al proyecto generado por `setup.sh`, llamado por JNI) y permiso `REQUEST_INSTALL_PACKAGES`. En Android 12+ con la app como instalador de origen el sistema actualiza sin pedir confirmación; si no, muestra su pantalla de confirmación. Android rechaza cualquier APK que no tenga la misma firma que el instalado: eso es la verificación de autenticidad (además del SHA-256).
- **Experiencia:** 8 s después de abrir busca, descarga en segundo plano y muestra una tarjeta «Versión X disponible · Instalar / Más tarde». Instalar guarda el proyecto antes. No se instala nada sin el toque del usuario, porque Android reinicia la app y cortaría el trabajo en curso. «Buscar actualizaciones» está también en el buscador.

## Consecuencias

- **La llave es para siempre:** si se pierde, ninguna tablet podrá actualizarse (habría que desinstalar). Guardar copia del `.jks`.
- El APK de depuración actual está firmado con otra llave: hay que desinstalarlo una vez e instalar el primer APK firmado (exporta tus proyectos antes: viven en el almacenamiento de la app).
- No probado en dispositivo ni con Android real: se validó con pruebas unitarias (comparación de versiones), compilación del puente JNI en el host y `tsc`/vitest. La primera actualización real (v0.1.3 sobre una v0.1.2 firmada) es la prueba de extremo a extremo.
