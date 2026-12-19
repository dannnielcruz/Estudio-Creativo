# ADR 0051 — App Android para tablet con S Pen

**Estado:** aceptada (2026-12-19)

## Contexto

Dani quiere usar Estudio en una Galaxy Tab S9 Ultra (14,6″, ~1480×924 dp, S Pen). Tauri 2 ya compila a Android (`tauri android`), y la interfaz web ya usa Pointer Events; faltaba lo propio de un tablet: dedos, lápiz con botón lateral, rechazo de palma y objetivos táctiles.

## Decisión

- **Mismo código, otro destino.** Se reutiliza la app (React + Rust). Rust separa lo de escritorio con `cfg(desktop)`: menú nativo, instancia única, actualizador y comprobación al arrancar. En Android `set_mode_menus` es un comando vacío. Las llaves de IA y de cuentas usan el almacén en memoria de `keyring` (duran la sesión; ver límites).
- **Entrada** en `apps/desktop/src/touch/`:
  - `penInput.ts` (puro): tipo de puntero, botón lateral del S Pen (`buttons & 2` con lápiz), extremo borrador (`buttons & 32`), presión, inclinación (`tiltAmount`, `tiltSize`: sombreado que ensancha el trazo con el lápiz tumbado, opcional) y `PalmGuard`: ignora toques mientras el lápiz está a menos de 700 ms o si el contacto mide más de 48 px.
  - `touchNav.ts`: `TouchNav` (puro) y `useTouchNav`: un dedo mueve la vista (por defecto) o actúa como ratón («Dedo: herramienta»), dos dedos mueven y hacen zoom con pellizco, toque breve de dos dedos = deshacer y de tres = rehacer. Se conecta a Foto, Vector y UI/Web; el lápiz nunca se intercepta.
  - Botón lateral del lápiz = mover la vista (Foto, Vector, UI); extremo borrador = borrar con el pincel.
- **Interfaz táctil.** `data-input="touch"` y `TouchDock` (deshacer, rehacer, modo del dedo, inclinación) aparecen solo con pantalla táctil sin ratón (`pointer: coarse` y `hover: none`, o Android). Con `pointer: coarse` los objetivos pasan a 40–48 px, se desactivan la selección de texto y el menú de pulsación larga. El tamaño lógico del S9 Ultra cabe en el diseño de escritorio, así que no hay un segundo diseño.
- **Compilación.** `pnpm android:setup` / `pnpm android:build` (scripts/android/) generan el proyecto Gradle (`tauri android init`) y un APK arm64 de depuración. El workflow `android.yml` es solo manual.

## Consecuencias

- No se pudo compilar el APK en la sesión de desarrollo (sin SDK/NDK ni acceso a `dl.google.com`): el código Rust se comprobó en escritorio y la entrada táctil con pruebas unitarias y E2E sintéticas. La primera compilación real puede pedir pequeños ajustes.
- Límites de la v1: sin cuentas de nube por OAuth (usa el selector de archivos del sistema), sin abrir `.estudio` desde el explorador de archivos con un toque, llaves de IA solo durante la sesión, sin atajos de teclado en pantalla (hay teclado Bluetooth: funcionan), Motion y Video sin gestos propios (solo con dedo/lápiz como puntero).
- Mover la vista con un dedo en lugar de dibujar es la opción por defecto para que la palma o un dedo suelto no manchen el lienzo; el interruptor del dock lo cambia.
