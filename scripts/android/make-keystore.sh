#!/usr/bin/env bash
# Crea UNA VEZ la llave con la que se firman los APK de la tablet y te imprime los 4 valores para los secretos de GitHub.
# Requiere Java (keytool). La llave y las contraseñas se quedan en tu equipo: guarda copia, sin ellas no hay actualizaciones.
set -euo pipefail
OUT="${1:-$HOME/estudio-android-firma}"
mkdir -p "$OUT"; cd "$OUT"
[ ! -e estudio-release.jks ] || { echo "Ya existe $OUT/estudio-release.jks; no se sobrescribe."; exit 1; }
PW=$(LC_ALL=C tr -dc 'A-Za-z0-9' </dev/urandom | head -c 24)
keytool -genkeypair -keystore estudio-release.jks -alias estudio -keyalg RSA -keysize 2048 -validity 10000 \
  -storepass "$PW" -keypass "$PW" -dname "CN=Estudio Creativo, O=Estudio Creativo"
umask 077
{
  echo "ANDROID_KEYSTORE_BASE64=$(base64 < estudio-release.jks | tr -d '\n')"
  echo "ANDROID_KEYSTORE_PASSWORD=$PW"
  echo "ANDROID_KEY_ALIAS=estudio"
  echo "ANDROID_KEY_PASSWORD=$PW"
} > secretos.txt
echo "Listo en $OUT:"
echo "  estudio-release.jks  → guarda copia en un lugar seguro"
echo "  secretos.txt         → pega cada línea como secreto en GitHub (Settings → Secrets and variables → Actions) y luego guárdalo o bórralo"
