#!/usr/bin/env bash
# APK de prueba (firmado con la llave de depuración de Android, solo para instalar a mano en tu tablet).
# Uso: pnpm android:build [--release]   (el release necesita tu propia llave: ver docs/android.md)
set -euo pipefail
cd "$(dirname "$0")/../.."
bash scripts/android/setup.sh
# shellcheck source=native-env.sh
source scripts/android/native-env.sh
MODE="--debug"; [ "${1:-}" = "--release" ] && MODE=""
# Galaxy Tab S9 Ultra = arm64 (aarch64).
pnpm --filter @estudio/desktop tauri android build $MODE --apk --target aarch64
find apps/desktop/src-tauri/gen/android -name "*.apk" -newer scripts/android/build.sh -print
