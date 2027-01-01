#!/usr/bin/env bash
# APK de release firmado + android-latest.json para el actualizador de la tablet (lo usa release.yml).
# Entorno: ANDROID_KEYSTORE_BASE64, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS, ANDROID_KEY_PASSWORD,
#          TAG (vX.Y.Z), RELEASES_REPO (dueño/nombre del repo público de releases), ANDROID_HOME, NDK_HOME.
# Salida: dist/android/estudio-creativo-android.apk y dist/android/android-latest.json
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${ANDROID_KEYSTORE_BASE64:?}" "${ANDROID_KEYSTORE_PASSWORD:?}" "${ANDROID_KEY_ALIAS:?}" "${ANDROID_KEY_PASSWORD:?}" "${TAG:?}" "${RELEASES_REPO:?}"

VERSION=$(node -p "require('./apps/desktop/src-tauri/tauri.conf.json').version")
[ "v$VERSION" = "$TAG" ] || { echo "La etiqueta $TAG no coincide con la versión $VERSION"; exit 1; }

bash scripts/android/setup.sh
# shellcheck source=native-env.sh
source scripts/android/native-env.sh
GEN=apps/desktop/src-tauri/gen/android

# La llave vive fuera del repositorio (secretos de Actions) y se escribe solo en el runner.
KS="${RUNNER_TEMP:-$(mktemp -d)}/estudio-release.jks"
echo "$ANDROID_KEYSTORE_BASE64" | base64 -d > "$KS"
cat > "$GEN/keystore.properties" <<PROPS
storeFile=$KS
storePassword=$ANDROID_KEYSTORE_PASSWORD
keyAlias=$ANDROID_KEY_ALIAS
keyPassword=$ANDROID_KEY_PASSWORD
PROPS

GRADLE="$GEN/app/build.gradle.kts"
if ! grep -q "estudio-release-signing" "$GRADLE"; then
cat >> "$GRADLE" <<'KTS'

// estudio-release-signing: firma el release con keystore.properties (lo escribe scripts/android/release.sh).
run {
    // Properties ya viene importado por la plantilla de Tauri; "java.util" aquí choca con la extensión java de Gradle.
    val props = Properties()
    val f = rootProject.file("keystore.properties")
    if (f.exists()) {
        f.inputStream().use { props.load(it) }
        android {
            signingConfigs {
                create("release") {
                    storeFile = file(props.getProperty("storeFile"))
                    storePassword = props.getProperty("storePassword")
                    keyAlias = props.getProperty("keyAlias")
                    keyPassword = props.getProperty("keyPassword")
                }
            }
            buildTypes { getByName("release") { signingConfig = signingConfigs.getByName("release") } }
        }
    }
}
KTS
fi

ESTUDIO_RELEASES_REPO="$RELEASES_REPO" pnpm --filter @estudio/desktop tauri android build --apk --target aarch64

APK=$(find "$GEN" -path "*release*" -name "*.apk" ! -name "*unsigned*" | head -1)
[ -n "$APK" ] || { echo "No se encontró el APK firmado (¿falló la firma?)"; find "$GEN" -name "*.apk"; exit 1; }

# Rust llama estos métodos por nombre (JNI): si R8 los quita, el APK compila pero falla en la tablet.
DEXDUMP=$(ls "$ANDROID_HOME"/build-tools/*/dexdump | tail -1)
DEX=$(mktemp); "$DEXDUMP" "$APK" > "$DEX"
for m in ApkInstaller:install ApkInstaller:status ApkInstaller:confirm ApkInstaller:browse Immersive:set ExternalMonitor:run IncomingFiles:copy IncomingFiles:clean DriveAuth:start DriveAuth:status DriveAuth:cancel DriveAuth:token DriveAuth:clear CloudAuth:open CloudAuth:load CloudAuth:save CloudAuth:delete ScreenRecorder:start ScreenRecorder:status ScreenRecorder:stop ScreenRecorder:discard; do
  awk -v c="'Lapp/estudiocreativo/desktop/${m%:*};'" -v n="'${m#*:}'" \
    '/Class descriptor/ { on = ($NF == c) } on && /^      name +:/ && $NF == n { found = 1 } END { exit !found }' "$DEX" \
    || { echo "El APK no conserva ${m%:*}.${m#*:}: revisa las reglas de R8 en scripts/android/setup.sh"; exit 1; }
done
rm -f "$DEX"

mkdir -p dist/android
cp "$APK" dist/android/estudio-creativo-android.apk
SHA=$(sha256sum dist/android/estudio-creativo-android.apk | cut -d' ' -f1)
URL="https://github.com/$RELEASES_REPO/releases/download/$TAG/estudio-creativo-android.apk"
node -e 'const [v,u,s]=process.argv.slice(1);console.log(JSON.stringify({version:v,url:u,sha256:s,notes:"Versión "+v+" de Estudio Creativo para tablet."},null,2))' "$VERSION" "$URL" "$SHA" > dist/android/android-latest.json
cat dist/android/android-latest.json
