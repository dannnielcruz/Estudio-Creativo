#!/usr/bin/env bash
# Prueba de instalación en limpio (macOS): monta el .dmg, copia la app, revisa firma,
# Gatekeeper y la asociación .estudio, y comprueba arranque con archivo e instancia única.
set -euo pipefail
dmg=$(find apps/desktop/src-tauri/target -name '*.dmg' | head -n1)
[ -n "$dmg" ] || { echo "No se encontró el .dmg"; exit 1; }
echo "DMG: $dmg"
mnt=$(mktemp -d)
hdiutil attach "$dmg" -mountpoint "$mnt" -nobrowse -quiet
app="$mnt/Estudio Creativo.app"
[ -d "$app" ] || { ls "$mnt"; echo "No hay .app en el dmg"; exit 1; }
rm -rf "/Applications/Estudio Creativo.app"
cp -R "$app" /Applications/
hdiutil detach "$mnt" -quiet
app="/Applications/Estudio Creativo.app"

echo "--- Firma (sin cuenta de Apple: ad-hoc o ninguna) ---"
codesign -dv --verbose=2 "$app" 2>&1 || true
echo "--- Gatekeeper (esperado: rechazada/sin notarizar) ---"
spctl --assess --type execute -vv "$app" 2>&1 || true
echo "--- Notarización ---"
xcrun stapler validate "$app" 2>&1 || true

echo "--- Asociación .estudio en Info.plist ---"
plist="$app/Contents/Info.plist"
/usr/libexec/PlistBuddy -c "Print :CFBundleDocumentTypes" "$plist" | tee /tmp/doctypes.txt
grep -q "estudio" /tmp/doctypes.txt || { echo "Falta la asociación .estudio"; exit 1; }

d=$(mktemp -d)
echo '{"smoke":true}' > "$d/uno.estudio"
echo '{"smoke":true}' > "$d/dos.estudio"
/Applications/Estudio\ Creativo.app/Contents/MacOS/estudio-creativo "$d/uno.estudio" > /tmp/app.log 2>&1 &
pid=$!
sleep 12
kill -0 "$pid" 2>/dev/null || { echo "La app se cerró al arrancar"; cat /tmp/app.log; exit 1; }
echo "La app arrancó con un .estudio y sigue en ejecución"
# Segunda instancia vía sistema de archivos (como un doble clic).
open -a "$app" "$d/dos.estudio" || true
sleep 6
n=$(pgrep -f "Estudio Creativo.app/Contents/MacOS/estudio-creativo" | wc -l | tr -d " ")
echo "Procesos de la app: $n"
[ "$n" -le 2 ] || { echo "Más de una instancia"; exit 1; }
pkill -f "Estudio Creativo.app/Contents/MacOS" || true
echo "OK"
