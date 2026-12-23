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
python3 - "$MANIFEST" <<'PY'
import sys
p = sys.argv[1]; s = open(p, encoding="utf-8").read()
if "REQUEST_INSTALL_PACKAGES" not in s:
    s = s.replace("<application", '<uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />\n    <application', 1)
open(p, "w", encoding="utf-8").write(s)
PY
PRO="$GEN/app/proguard-rules.pro"; touch "$PRO"
grep -q ApkInstaller "$PRO" || echo "-keep class app.estudiocreativo.desktop.ApkInstaller { *; }" >> "$PRO"
grep -q "desktop.Immersive " "$PRO" || echo "-keep class app.estudiocreativo.desktop.Immersive { *; }" >> "$PRO"
grep -q "desktop.ExternalMonitor " "$PRO" || echo "-keep class app.estudiocreativo.desktop.ExternalMonitor { *; }" >> "$PRO"
echo "Listo. Compila con: pnpm android:build"
