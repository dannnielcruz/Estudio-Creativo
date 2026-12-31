# ADR 0133 — Importar diseños de Figma en UI / Web

## Contexto

Traer a UI / Web un diseño hecho en Figma: páginas, marcos, auto layout, textos, estilos, componentes e imágenes, y
decir qué no se pudo traducir.

## Decisión

- Se usa la API REST oficial con la **llave personal de cada persona** (permiso `file_content:read`, solo lectura).
  La llave se guarda en el almacén seguro del sistema (Keychain, Administrador de credenciales, Secret Service,
  Keystore). La interfaz puede guardarla, borrarla o saber si existe; no hay comando que la devuelva, y no va al
  proyecto ni a registros.
- Toda la red pasa por Rust (`src-tauri/src/figma.rs`): host fijo `api.figma.com` y dos rutas de lectura
  (`/v1/files/:key?geometry=paths` y `/v1/files/:key/images`), sin redirecciones. Las imágenes se bajan sin la llave,
  solo por HTTPS desde `figma.com` o `amazonaws.com`, y se comprueba su formato. La CSP no cambia.
- Cada importación hace **una** lectura del archivo (Figma limita mucho las lecturas, sobre todo con asiento de solo
  lectura). Si responde 429 se dice cuánto hay que esperar.
- El traductor (`packages/document/src/ui/figma.ts`) es puro y se prueba con respuestas de ejemplo. Lo importado se
  agrega como páginas nuevas en un solo paso de Deshacer. No cambia el formato `.estudio`.
- Las figuras vectoriales, booleanas y arcos entran como imagen SVG con su geometría: se ven igual, pero no quedan
  editables como trazado (el espacio UI no tiene trazados).
- Los agentes no tienen acceso: la llave y la red quedan fuera de su catálogo (`fueraDelProyecto`).

## Límites (se avisan en el resumen)

Modos de fusión, máscaras, desenfoque del fondo, varios rellenos superpuestos, bordes discontinuos o por lado,
posición absoluta dentro de auto layout, tamaños mínimos y máximos, variables, prototipos, listas, giros de marcos y
textos, componentes de otra biblioteca e instancias que cambian la estructura (entran como marcos sueltos), y
elementos de FigJam. Las tipografías no se descargan: si no están en el equipo se ve Inter.
