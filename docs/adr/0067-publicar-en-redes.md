# ADR 0067 — Publicar en redes desde la app

## Decisión

- Cada persona registra su propia app en cada red y pega su token o sus claves. La app no lleva secretos
  ni necesita servidor. Todo se guarda en el llavero del sistema; solo Mac y Windows.
- La red sale de Rust (`src-tauri/src/publish/`); la interfaz nunca recibe los tokens.
- Nada se publica sin confirmar cuenta, red, visibilidad y contenido.
- `publicaciones.json` anota cada envío. Tras un corte se comprueba antes de repetir; si no se puede
  saber, se pregunta. En YouTube se retoma la misma sesión de subida, que no puede duplicar.
- Facebook, YouTube, Instagram (solo reels) y LinkedIn. TikTok, Pinterest y X quedan desactivadas.
- Instagram y LinkedIn se conectan pegando un token: no se guarda ningún secreto de app.

## Consecuencias

- No hay cambio en el formato `.estudio`: el proyecto solo guarda el estado «publicada».
- Instagram con imágenes necesita un alojamiento público; mientras no exista se usa el paquete manual.
- No se probó contra las redes reales: las pruebas usan servidores simulados.
