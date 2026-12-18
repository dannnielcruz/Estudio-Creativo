# Imagen con IA

Botón **IA** de la barra superior (o **Ctrl/⌘+Shift+I**) en cualquier espacio. Cinco funciones:

| Función          | Qué hace                                                                | Necesita                                    |
| ---------------- | ----------------------------------------------------------------------- | ------------------------------------------- |
| **Crear**        | Imagen nueva desde una descripción, 1 a 4 resultados.                   | Texto.                                      |
| **Rellenar**     | Rellena o cambia lo que hay dentro de una selección.                    | Selección (herramienta de selección, Foto). |
| **Expandir**     | Amplía el lienzo hacia los lados que elijas y continúa la imagen.       | Píxeles por lado.                           |
| **Quitar fondo** | Deja el sujeto con transparencia; la capa original queda oculta debajo. | Una capa de imagen seleccionada.            |
| **Variaciones**  | Versiones distintas de la capa seleccionada (o de todo el lienzo).      | Opcional: qué cambiar.                      |

Los resultados se ven en miniatura y **«Usar como capa»** los añade (un paso de historial; **Deshacer** lo quita). Un resultado se puede usar varias veces. Funciona igual en Foto, Vector, UI/Web y Marca porque es una capa raster normal del proyecto.

## Conectar tu cuenta (una sola vez)

La app no incluye IA propia: usas **tu** cuenta y pagas solo lo que uses. En el diálogo, ⚙ **Ajustes**:

1. Elige proveedor (**OpenAI**, recomendado, o **Stability AI**).
2. Crea la llave (la pantalla lo guía: OpenAI → platform.openai.com/api-keys, con saldo/límite de gasto en Billing; Stability → platform.stability.ai/account/keys).
3. Pégala y pulsa **Guardar en el llavero**. Queda en el Keychain (Mac) o el Administrador de credenciales (Windows). Nunca va en el proyecto ni en el repositorio, y la ventana no puede leerla de vuelta.

**Modelo**: campo editable; si el proveedor lanza uno nuevo, escríbelo ahí. **Calidad** (OpenAI): automática, rápida/barata, media o alta (más cara).

## Costos y límites

- Cada imagen la cobra el proveedor a tu cuenta; pide menos resultados si quieres gastar menos. Pon un límite mensual en el panel del proveedor.
- Imágenes enviadas: se componen del lienzo (no se envía el proyecto completo) y se escalan a ≤ 1536 px.
- Expandir: hasta 8192 px por lado en el lienzo resultante.
- Quitar fondo es más fiel con Stability AI (endpoint dedicado); con OpenAI se pide por texto.

## Seguridad

Ver [ADR 0006](adr/0006-imagenes-con-ia-proveedor-propio.md) y [seguridad de escritorio](desktop/seguridad.md): llave en el llavero, red hecha por Rust con hosts y rutas fijos, CSP sin red externa. En el navegador la llave solo vive en la pestaña.

## Para añadir un proveedor

1. `apps/desktop/src/ai/providers/<id>.ts` implementando `AiProvider` (ver `openai.ts`).
2. Registrarlo en `providers/index.ts`.
3. En `src-tauri/src/ai.rs`: host y prefijos permitidos en `provider_rule` (con prueba) y en `transport.ts` la base web.
4. Pruebas en `src/ai/ai.test.ts`.

## Pruebas

`pnpm test` (adaptadores, errores, geometría) · `pnpm e2e` → `e2e/ia.spec.ts` (proveedor simulado con `page.route`, y el llavero simulado en escritorio) · `cargo test` (rutas permitidas y validación de llaves).
