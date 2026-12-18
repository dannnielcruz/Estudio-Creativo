# Seguridad de la app de escritorio

Qué está configurado y por qué. Lo verifica `scripts/check-tauri-security.mjs` en cada PR.

## CSP (Content Security Policy)

Definida en `apps/desktop/src-tauri/tauri.conf.json` → `app.security.csp`:

| Directiva                                                  | Valor                                          | Motivo                                                                                                       |
| ---------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `default-src`                                              | `'self'`                                       | Todo lo demás se bloquea por defecto.                                                                        |
| `script-src`                                               | `'self' 'wasm-unsafe-eval'`                    | Sin scripts en línea ni `eval`. `wasm-unsafe-eval` solo por si una dependencia (códecs) compila WebAssembly. |
| `style-src`                                                | `'self' 'unsafe-inline'`                       | React aplica estilos en línea (`style=""`). Los estilos no ejecutan código.                                  |
| `img-src` / `media-src`                                    | `'self' data: blob:`                           | Miniaturas, capas y medios se crean como `blob:`/`data:`.                                                    |
| `connect-src`                                              | `'self' ipc: http://ipc.localhost blob: data:` | Solo el canal interno de Tauri; **ninguna red externa**.                                                     |
| `worker-src`                                               | `'self' blob:`                                 | Workers locales.                                                                                             |
| `object-src`, `base-uri`, `form-action`, `frame-ancestors` | `'none'`                                       | Sin plugins, sin `<base>`, sin formularios ni incrustaciones.                                                |

En desarrollo (`devCsp`) se permite el servidor de Vite (`ws://127.0.0.1:1420`) y scripts en línea para el refresco en caliente; **no** afecta al instalador.
Las cuentas de nube (OAuth) **no** añaden dominios: toda la red sale de Rust (`accounts.rs`, `remote.rs`, `oauth.rs`) y la interfaz solo usa comandos propios; ver [nube-cuentas.md](../nube-cuentas.md).

## Permisos de archivos

La capacidad `capabilities/default.json` ya **no** define alcance (antes era casi todo `$HOME`). El plugin `fs` solo puede leer/escribir:

1. Rutas que el usuario elige en un diálogo nativo de guardar/abrir (el plugin de diálogo las añade al alcance al elegirlas).
2. Archivos `.estudio` que el sistema entrega al abrir (doble clic, "Abrir con…", segunda instancia): Rust valida extensión y existencia y los añade al alcance (`src-tauri/src/opener.rs`, con pruebas).

Los comandos propios de nube/archivo (`project_*`, `cloud_*`) amplían lo que la interfaz puede hacer solo dentro de carpetas de nube detectadas, con las mismas rutas del alcance de `fs` o con rutas dentro de una carpeta de nube; ver [nube-por-carpeta.md](../nube-por-carpeta.md).

Los comandos `link_register`, `link_stat` y `link_read` (objetos inteligentes vinculados) solo leen imágenes que la persona eligió en el selector; esas rutas se recuerdan en `linked-files.json` (carpeta de datos de la app); ver [ADR 0027](../adr/0027-objetos-inteligentes-vinculados.md).

Los comandos `accounts_*`, `account_*` y `remote_*` solo operan sobre cuentas conectadas; los tokens viven en el llavero del sistema y nunca llegan a la interfaz.

Permisos concedidos: `dialog:allow-open/save`, `fs:allow-read-file`, `fs:allow-write-file`. No hay lectura de directorios, borrado, renombrado ni `exists`.

## Llaves de IA y red de proveedores

Las llaves de OpenAI/Stability viven en el llavero del sistema (`keyring`). Los comandos `ai_key_set`, `ai_key_has` y `ai_key_clear` solo guardan, consultan y borran: **ninguno devuelve la llave**. `ai_http` hace la petición desde Rust con host fijo por proveedor y prefijos de ruta permitidos (`/v1/images/`, `/v2beta/stable-image/`), sin redirecciones y con tope de tamaño; por eso `connect-src` sigue sin red externa (lo comprueba `check-tauri-security.mjs`). Ver [ADR 0006](../adr/0006-imagenes-con-ia-proveedor-propio.md).

## Instancia única

`tauri-plugin-single-instance`: abrir otro `.estudio` con la app ya abierta enfoca la ventana existente y le entrega el archivo.

## Pendiente conscientemente

- Los proyectos `.estudio` aún no tienen validación estricta al abrir (va en la fase de formato de proyecto).
- Los proyectos con medios de video aún dependen de IndexedDB (idem).
