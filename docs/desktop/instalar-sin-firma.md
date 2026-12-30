# Instalar sin firma (mientras no haya cuentas de firma)

Los instaladores de CI están sin firmar de Apple/Microsoft. Esto es lo que verá el usuario y cómo continuar. Cada ejecución de **Instaladores de escritorio** registra en su log el estado real de firma/Gatekeeper (`spctl`, `codesign`, `Get-AuthenticodeSignature`).

## macOS (Gatekeeper)

Los instaladores de Mac son solo para chip Apple (M1 o posterior).

- Al abrir el `.dmg` y arrastrar la app a Aplicaciones, la primera vez macOS muestra que **no puede verificar que la app esté libre de software malicioso** (o que "está dañada" si se descargó con cuarentena y sin firma válida).
- macOS 15 (Sequoia) y posteriores: ya no sirve clic derecho → Abrir. Hay que intentar abrirla una vez, luego ir a **Ajustes del Sistema → Privacidad y seguridad**, bajar hasta el aviso sobre "Estudio Creativo" y pulsar **Abrir de todos modos** (pide contraseña).
- macOS 14 y anteriores: clic derecho → **Abrir** → **Abrir**.
- Si dice "dañada": `xattr -dr com.apple.quarantine "/Applications/Estudio Creativo.app"`.
- En Apple Silicon la app lleva firma ad-hoc que Tauri añade; no evita el aviso, solo permite ejecutar.

## Windows (SmartScreen)

- Al ejecutar el `.exe`: pantalla azul **"Windows protegió tu PC"** con editor desconocido.
- Pulsar **Más información** → **Ejecutar de todos modos**.
- Las firmas OV acumulan reputación con el tiempo; la firma con Trusted Signing la tiene desde el inicio.
- Windows 11 con "Smart App Control" activo puede **bloquear** el instalador sin firma sin opción de omitirlo; en ese caso hace falta firma real.

## Asociación de archivos

Tras instalar, doble clic en un `.estudio` abre la app (o la enfoca si ya está abierta). En Windows aparece en "Abrir con…" al instalar.

> Esta guía describe el comportamiento documentado de cada sistema; las capturas de las pantallas reales no se pudieron tomar en CI (sin pantalla). El job de CI valida instalación, asociación, arranque con archivo e instancia única y registra el estado de firma.

## Resultado medido en CI (instalación en limpio)

- **macOS (chip Apple)**: el `.dmg` monta y la app se copia a Aplicaciones; `codesign` muestra firma **ad-hoc** válida (sellada, sin Team ID); `spctl` → **rejected**; sin ticket de notarización. La asociación `.estudio` está en `Info.plist`. Arranca con un `.estudio` como argumento y un segundo arranque no crea otra instancia.
- **Windows**: el instalador NSIS se instala en silencio en `%LOCALAPPDATA%\Estudio Creativo`; instalador y `.exe` salen como **NotSigned**; registra `HKCU\Software\Classes\.estudio`; arranca con un `.estudio` y la segunda instancia no abre otra ventana.
- No probado en CI: el doble clic del Finder/Explorador real (se prueba con argumentos y `open -a`), ni las pantallas de Gatekeeper/SmartScreen (la descripción de arriba es la documentada por cada sistema).
