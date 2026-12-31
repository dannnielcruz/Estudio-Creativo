# Estudio en Android (tablet con S Pen)

Pensado para la Galaxy Tab S9 Ultra (arm64). Decisiones en [ADR 0053](adr/0053-android-tablet-s-pen.md).

## Qué hace en la tablet

- **S Pen**: presión en el pincel; **botón lateral = mover la vista** (Foto, Vector, UI/Web); extremo borrador (si el lápiz lo tiene) borra; **inclinación**: con el botón «✎∠» del dock, el trazo se ensancha con el lápiz tumbado.
- **Rechazo de palma**: mientras el lápiz está cerca de la pantalla (y 0,7 s después) los toques se ignoran; también los contactos muy anchos.
- **Dedos**: un dedo mueve la vista (o usa la herramienta si cambias «Dedo: herramienta» en el dock); dos dedos mueven y hacen zoom con pellizco; **toque con dos dedos = deshacer, con tres = rehacer**.
- Botones y controles más grandes cuando la pantalla es táctil; sin selección de texto ni menú de pulsación larga sobre el lienzo.
- Teclado Bluetooth: los atajos funcionan igual que en escritorio.

## Compilar el APK

Requisitos: JDK 17, Android SDK y NDK (`ANDROID_HOME`, `NDK_HOME`), Rust y pnpm.

El motor de subtítulos (whisper.cpp) además necesita CMake y libclang; las variables están en
`scripts/android/native-env.sh` (las cargan `build.sh` y `release.sh`).

```bash
pnpm android:build            # APK de depuración arm64 (firmado con la llave de depuración, solo para instalar a mano)
adb install -r <ruta del .apk>   # o copia el APK a la tablet y ábrelo (permite «orígenes desconocidos»)
```

`pnpm android:setup` solo prepara el proyecto Gradle (`src-tauri/gen/android`).

**Sin instalar nada**: Actions → «APK de Android (prueba)» → Run workflow (≈ 15–25 min de Linux, unos US$0,10–0,20) y descarga el artefacto `estudio-android-debug`.

**Release firmado** (Play Store o distribución propia): crea tu llave con `keytool -genkey -v -keystore estudio.jks -alias estudio -keyalg RSA -keysize 2048 -validity 10000`, guarda `keystore.properties` en `gen/android` (fuera de git) y corre `pnpm android:build --release`. La llave es tuya: sin ella no se pueden publicar actualizaciones.

## Límites de la primera versión

- **Archivos hacia Rust**: en Android Tauri no recibe cuerpos binarios (llegan como lista JSON). Ningún comando exige `InvokeBody::Raw` (`ipc_body::take`) y la interfaz manda los archivos con `invokeBytes`, por trozos. Guardar y exportar usan `content_write`, que relee lo escrito y restaura lo anterior si falla.
- **Google Drive en línea** (ADR 0074): conectar la cuenta, explorar, abrir, importar y guardar, como en escritorio. OneDrive y Dropbox no tienen conexión propia ni hay carpetas sincronizadas. **Abrir** y **Guardar como** usan el selector del sistema, que ya incluye Drive, OneDrive y Dropbox si tienen su app; el selector presta solo lectura al abrir, así que el primer Guardar de un proyecto abierto así pregunta dónde, sin detección de cambios hechos por fuera ni reemplazo atómico.
- Una sola ventana y sin vincular archivos (objetos inteligentes vinculados).
- Sin voz generada (solo Mac y Windows). La publicación directa en redes sí funciona (ADR 0104).
- Las llaves de IA se guardan solo mientras la app está abierta.
- Motion y Video no tienen gestos propios en la línea de tiempo (sí el lápiz y el dedo como puntero).

## Grabar la pantalla ([ADR 0128](adr/0128-grabar-pantalla.md))

`scripts/android/ScreenRecorder.kt` (lo copia `setup.sh`). Pide micrófono, avisos y el permiso de proyección en cada
toma; mientras graba hay un aviso fijo con «Detener». Máximo 15 minutos.

## Actualizaciones automáticas ([ADR 0058](adr/0058-actualizacion-automatica-android.md))

Cada release (`Publicar versión`) compila también el APK firmado y lo publica junto a los instaladores de Mac y Windows, con `android-latest.json`. La app en la tablet busca 8 s después de abrir, descarga en segundo plano y muestra «Versión X disponible · Instalar». Al tocar Instalar espera a lo que esté en curso, guarda el proyecto ([ADR 0066](adr/0066-guardar-antes-de-actualizar.md)) y Android instala encima (sin pantalla extra en Android 12+ si la app instaló la versión anterior; si no, confirma una vez). También: buscador → «Buscar actualizaciones».

**Si no avanza.** Android contesta a la instalación por su cuenta (o no contesta). La app le pregunta cada segundo y la tarjeta muestra lo que pase: falta confirmar («Abrir confirmación»), el motivo del rechazo, o «no avanza» tras 45 s. En los tres casos ofrece «Descargar a mano», que baja el APK con el navegador; se instala encima y conserva los proyectos (misma firma). No hay que desinstalar. En las 0.1.4 y 0.1.5 la tarjeta se quedaba en «Instalando…» porque la respuesta de Android solo iba al registro del sistema.

La 0.1.3 salió sin el método instalador (R8 lo quitó) y no puede actualizarse sola: hay que instalar el APK siguiente a mano, encima. `release.sh` ahora se detiene si el APK no conserva las clases que Rust llama.

Si los instaladores de Mac y Windows ya se publicaron y solo falló el APK, lanza `Publicar versión` con la misma etiqueta y marca **solo_android**: compila y sube únicamente la tablet.

**Una sola vez (Dani):** crear la llave con `bash scripts/android/make-keystore.sh` (necesita Java; deja `~/estudio-android-firma/secretos.txt`) y pegar sus 4 líneas como secretos del repositorio (Settings → Secrets and variables → Actions): `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. **Guarda copia del `.jks` y las contraseñas**: sin ellas no hay actualizaciones. Usa la variable `RELEASES_REPO` y el token `RELEASES_REPO_TOKEN` ya configurados para Mac y Windows.

**Primera vez:** el APK de depuración (llave distinta) no puede actualizarse a uno firmado: desinstálalo e instala el primero firmado (exporta antes tus proyectos). Desde entonces, todo es automático.

## Abrir archivos desde otras apps

En «Abrir con» y «Compartir», la app aparece para proyectos `.estudio`, imágenes, PSD, RAW, SVG, video y audio. El archivo se copia a la app y se abre como proyecto nuevo (guardar no modifica el original). La lista está en `apps/desktop/file-types.json`; ver [docs/desktop/abrir-con.md](desktop/abrir-con.md).
