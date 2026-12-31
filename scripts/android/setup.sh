#!/usr/bin/env bash
# Prepara el proyecto Android de Tauri (una sola vez por equipo / por CI).
# Requisitos: JDK 17, Android SDK + NDK (variables ANDROID_HOME y NDK_HOME), Rust y pnpm. Ver docs/android.md.
set -euo pipefail
cd "$(dirname "$0")/../.."

: "${ANDROID_HOME:?Falta ANDROID_HOME (carpeta del SDK de Android)}"
: "${NDK_HOME:?Falta NDK_HOME (carpeta del NDK de Android)}"
command -v java >/dev/null || { echo "Falta Java (JDK 17)"; exit 1; }

rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android
pnpm install --frozen-lockfile

GEN=apps/desktop/src-tauri/gen/android
if [ ! -d "$GEN" ]; then
  pnpm --filter @estudio/desktop tauri android init --ci
fi

# Ajustes de tablet en el manifiesto generado: ventana redimensionable (pantalla dividida / DeX) y pantalla táctil.
MANIFEST="$GEN/app/src/main/AndroidManifest.xml"
python3 - "$MANIFEST" <<'PY'
import re, sys
p = sys.argv[1]; s = open(p, encoding="utf-8").read()
if "resizeableActivity" not in s:
    s = s.replace("<activity", '<activity\n            android:resizeableActivity="true"', 1)
if "android.hardware.touchscreen" not in s:
    s = s.replace("<application", '<uses-feature android:name="android.hardware.touchscreen" android:required="true" />\n    <application', 1)
open(p, "w", encoding="utf-8").write(s)
print("Manifiesto ajustado:", p)
PY

# Actualización automática: instalador de APK (lo llama Rust por JNI), permiso y regla para que R8 no lo elimine.
JAVA_DIR="$GEN/app/src/main/java/app/estudiocreativo/desktop"
mkdir -p "$JAVA_DIR"
cp scripts/android/ApkInstaller.kt "$JAVA_DIR/ApkInstaller.kt"
cp scripts/android/Immersive.kt "$JAVA_DIR/Immersive.kt"
cp scripts/android/ExternalMonitor.kt "$JAVA_DIR/ExternalMonitor.kt"
cp scripts/android/IncomingFiles.kt "$JAVA_DIR/IncomingFiles.kt"
cp scripts/android/DriveAuth.kt "$JAVA_DIR/DriveAuth.kt"
cp scripts/android/CloudAuth.kt "$JAVA_DIR/CloudAuth.kt"
cp scripts/android/SystemBars.kt "$JAVA_DIR/SystemBars.kt"
cp scripts/android/ScreenRecorder.kt "$JAVA_DIR/ScreenRecorder.kt"
# Margen para la barra de estado y la de navegación: MainActivity (de la plantilla de Tauri) llama a SystemBars.
python3 -I - "$JAVA_DIR/MainActivity.kt" <<'PY'
import sys
p = sys.argv[1]; s = open(p, encoding="utf-8").read()
if "SystemBars.fit" not in s:
    call = "super.onCreate(savedInstanceState)"
    if call not in s:
        sys.exit("MainActivity cambió: no se encontró " + call)
    s = s.replace(call, call + "\n    SystemBars.fit(this)", 1)
    open(p, "w", encoding="utf-8").write(s)
if "useWideViewPort" not in s:
    # «Tamaño de la interfaz» usa la etiqueta viewport (la vista web de Android no tiene zoom propio).
    end = s.rstrip()
    body = end[:-1] if end.endswith("}") else end + " {\n"
    s = body.rstrip() + "\n\n  override fun onWebViewCreate(webView: android.webkit.WebView) {\n    super.onWebViewCreate(webView)\n    webView.settings.useWideViewPort = true\n  }\n}\n"
    open(p, "w", encoding="utf-8").write(s)
PY
python3 - "$MANIFEST" <<'PY'
import sys
p = sys.argv[1]; s = open(p, encoding="utf-8").read()
if "REQUEST_INSTALL_PACKAGES" not in s:
    s = s.replace("<application", '<uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />\n    <application', 1)
# Grabar voz en Video: la tablet pide el permiso la primera vez (lo gestiona el WebView de Tauri).
for perm in ("RECORD_AUDIO", "MODIFY_AUDIO_SETTINGS"):
    if "android.permission." + perm not in s:
        s = s.replace("<application", '<uses-permission android:name="android.permission.%s" />\n    <application' % perm, 1)
if "android.hardware.microphone" not in s:
    s = s.replace("<application", '<uses-feature android:name="android.hardware.microphone" android:required="false" />\n    <application', 1)
open(p, "w", encoding="utf-8").write(s)
PY
PRO="$GEN/app/proguard-rules.pro"; touch "$PRO"
# La plantilla de Tauri termina sin salto de línea: sin esto la primera regla queda dentro de un comentario.
[ -z "$(tail -c1 "$PRO")" ] || echo >> "$PRO"
for c in ApkInstaller Immersive ExternalMonitor IncomingFiles DriveAuth CloudAuth ScreenRecorder; do
  rule="-keep class app.estudiocreativo.desktop.$c { *; }"
  grep -qxF -- "$rule" "$PRO" || echo "$rule" >> "$PRO"
done
# Google Drive (DriveAuth.kt): librería de autorización de Google y su actividad transparente.
GRADLE_APP="$GEN/app/build.gradle.kts"
grep -q "play-services-auth" "$GRADLE_APP" || printf '\ndependencies {\n    implementation("com.google.android.gms:play-services-auth:22.0.0")\n}\n' >> "$GRADLE_APP"
python3 -I - "$MANIFEST" <<'PY'
import sys
p = sys.argv[1]; s = open(p, encoding="utf-8").read()
if "DriveAuthActivity" not in s:
    s = s.replace("</application>", """    <activity
            android:name=".DriveAuthActivity"
            android:exported="false"
            android:configChanges="orientation|keyboardHidden|keyboard|screenSize|smallestScreenSize|screenLayout|uiMode|density"
            android:theme="@android:style/Theme.Translucent.NoTitleBar" />
    </application>""", 1)
open(p, "w", encoding="utf-8").write(s)
PY
# Grabar la pantalla (ScreenRecorder.kt): permisos, la ventana que los pide y el servicio con su aviso fijo.
python3 -I - "$MANIFEST" <<'PY'
import sys
p = sys.argv[1]; s = open(p, encoding="utf-8").read()
for perm in ("FOREGROUND_SERVICE", "FOREGROUND_SERVICE_MEDIA_PROJECTION", "FOREGROUND_SERVICE_MICROPHONE", "POST_NOTIFICATIONS"):
    if 'android.permission.%s"' % perm not in s:
        s = s.replace("<application", '<uses-permission android:name="android.permission.%s" />\n    <application' % perm, 1)
if "ScreenRecordService" not in s:
    s = s.replace("</application>", """    <activity
            android:name=".ScreenRecordActivity"
            android:exported="false"
            android:configChanges="orientation|keyboardHidden|keyboard|screenSize|smallestScreenSize|screenLayout|uiMode|density"
            android:theme="@android:style/Theme.Translucent.NoTitleBar" />
        <service
            android:name=".ScreenRecordService"
            android:exported="false"
            android:foregroundServiceType="mediaProjection|microphone" />
    </application>""", 1)
open(p, "w", encoding="utf-8").write(s)
PY
# «Abrir con» y «Compartir»: filtros de la actividad principal (generados por scripts/file-types.mjs).
python3 -I - "$MANIFEST" scripts/android/intent-filters.xml <<'PY'
import re, sys
p, filters = sys.argv[1], open(sys.argv[2], encoding="utf-8").read()
s = open(p, encoding="utf-8").read()
begin, end = "<!-- estudio-file-types -->", "<!-- /estudio-file-types -->"
s = re.sub(re.escape(begin) + ".*?" + re.escape(end) + r"\s*", "", s, flags=re.S)
i = s.index("</activity>")
s = s[:i] + begin + "\n" + filters + end + "\n        " + s[i:]
# Una sola instancia: el archivo llega a la app que ya está abierta (onNewIntent).
if "android:launchMode" not in s:
    s = s.replace("<activity", '<activity\n            android:launchMode="singleTask"', 1)
open(p, "w", encoding="utf-8").write(s)
PY
echo "Listo. Compila con: pnpm android:build"
