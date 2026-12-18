# ADR 0006 — Imágenes con IA: proveedor intercambiable, llave propia en el llavero

**Estado:** aceptado

## Contexto

Queremos crear imágenes, rellenar o expandir dentro de una selección, quitar fondos y crear variaciones, desde cualquier espacio. Restricciones: sin servidor propio ni costos recurrentes para el producto, la llave nunca puede acabar en el repositorio, en el proyecto `.estudio` ni al alcance del código de la ventana, y los proveedores y modelos cambian cada pocos meses.

## Decisión

1. **Cada persona trae su propia llave** (BYOK). Sin intermediarios: la app habla directo con el proveedor y cada imagen se cobra en la cuenta de esa persona.
2. **Interfaz `AiProvider` (`apps/desktop/src/ai/types.ts`)**: adaptadores puros que convierten una operación (`generate`, `fill`, `removeBackground`, `variations`) en una petición HTTP y la respuesta en PNG. No saben de llaves ni de red; reciben una función `send`. Añadir un proveedor = un archivo en `ai/providers/` y una línea en `index.ts`.
3. **Proveedor predeterminado: OpenAI** (API de imágenes: `/v1/images/generations` y `/v1/images/edits`).
   - Una sola cuenta cubre las cuatro operaciones: crear, editar con máscara (el canal alfa marca lo que se pinta), variaciones y fondo transparente (`background: "transparent"`).
   - Es el formato que replican la mayoría de pasarelas y proveedores compatibles, así que es el menor riesgo de quedar atados.
   - Precio por imagen en centavos de dólar (según la comparativa de OpenRouter de septiembre de 2026, ≈ US$0.006 a 1024² en calidad por defecto; la calidad alta cuesta mucho más). Es un dato que cambia: la app no promete precios, remite a la cuenta del proveedor.
4. **Alternativa incluida: Stability AI**, porque tiene endpoints dedicados de inpainting (`/v2beta/stable-image/edit/inpaint`) y de quitar fondo (`/edit/remove-background`) que respetan mejor los píxeles originales que pedirlo con texto. La persona lo elige en Ajustes de IA.
5. **El modelo es un campo editable** (por proveedor, con valor predeterminado). Cuando salga un modelo nuevo no hace falta publicar una versión de la app. Si el modelo no existe, el error lo nombra y manda a Ajustes.
6. **La llave vive en el llavero del sistema** (Keychain en macOS, Administrador de credenciales en Windows; crate `keyring`). Desde la interfaz solo se puede guardar, borrar o preguntar si existe: **ningún comando devuelve la llave**.
7. **La red la hace Rust** (`src-tauri/src/ai.rs`, comando `ai_http`): arma la URL con un host fijo por proveedor y una lista de prefijos de ruta permitidos, añade `Authorization`, no sigue redirecciones y limita el tamaño de la respuesta. Así la **CSP no cambia** (`connect-src` sigue sin red externa; `scripts/check-tauri-security.mjs` lo vigila) y un fallo de seguridad en la ventana no puede sacar la llave ni llamar a hosts arbitrarios.
8. **En el navegador** (versión web y pruebas) la llave vive solo en la memoria de la pestaña y se usa con `fetch`. No se guarda en `localStorage`.
9. **Sin cambios en `packages/document`.** Todo resultado entra como **capa raster normal** con un único paso de historial (deshacer funciona) y viaja en el `.estudio` como cualquier imagen. Por eso funciona igual en Foto, Vector, UI/Web y Marca. Expandir usa `cropDocument` (ya existente) con un rectángulo mayor que el lienzo.

## Cómo se arman rellenar y expandir

Se toma una región alrededor del hueco (selección o franjas nuevas) con contexto, se compone en plano, se escala al tamaño que acepta el proveedor y se envía junto con una máscara. Del resultado solo se conserva lo que cae dentro del hueco (recortado con su forma); queda como capa nueva sobre el original, sin tocar los píxeles de abajo.

## Consecuencias

- Quitar fondo con OpenAI se pide con texto y es menos fiel que el endpoint de Stability; la interfaz lo permite igual y la documentación recomienda Stability si importa la fidelidad.
- Fuera de alcance por ahora: trazar la imagen a vector (Vector), aumentar resolución, y llaves por proyecto o por equipo.
- Sin llaves de prueba en CI: los adaptadores se prueban con peticiones simuladas (`vitest`), el flujo con `page.route` en Playwright y la parte de Rust (rutas permitidas, validación de llaves) con `cargo test`. La llamada real al proveedor no está probada de punta a punta (requiere una llave de verdad).
