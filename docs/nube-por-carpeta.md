# Nube por carpeta (iCloud Drive, OneDrive, Dropbox, Google Drive)

Fase 5. La app abre y guarda proyectos `.estudio` en las carpetas que **ya sincronizan** los clientes de escritorio de cada servicio. No hay OAuth, ni cuentas, ni red en la app: el cliente de cada proveedor sube y baja los archivos; la app solo los lee y escribe con cuidado. La conexión directa con cuentas (OAuth) es una función aparte: ver [nube-cuentas.md](nube-cuentas.md). La CSP sigue sin permitir dominios externos.

Solo existe en la app de escritorio. En el navegador, Guardar sigue descargando el archivo y no hay menú de nube.

## Qué se detecta

Código: `apps/desktop/src-tauri/src/cloud.rs` (`detect`, función pura con pruebas sobre carpetas temporales).

| Servicio     | macOS                                                                   | Windows                                                                                                        |
| ------------ | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| iCloud Drive | `~/Library/Mobile Documents/com~apple~CloudDocs`                        | `~\iCloudDrive`, `~\iCloud Drive`                                                                              |
| OneDrive     | `~/Library/CloudStorage/OneDrive-*` (personal y empresa), `~/OneDrive*` | variables `OneDrive`, `OneDriveConsumer`, `OneDriveCommercial`; `~\OneDrive*` (p. ej. `OneDrive - Empresa`)    |
| Dropbox      | `~/Library/CloudStorage/Dropbox*`, `~/Dropbox*`, `~/.dropbox/info.json` | `~\Dropbox*`, `%APPDATA%\Dropbox\info.json`, `%LOCALAPPDATA%\Dropbox\info.json` (cuenta personal y de empresa) |
| Google Drive | `~/Library/CloudStorage/GoogleDrive-*`, `~/My Drive` / `~/Mi unidad`    | unidad virtual con `My Drive` / `Mi unidad` (`G:\`); modo duplicado en `~\My Drive` / `~\Mi unidad`            |

Se ignoran las carpetas que no existen y los duplicados (se comparan rutas reales). Las carpetas de nube que estén en otro lugar siguen accesibles con **Abrir** y **Guardar como…** (selector del sistema).

> Si la carpeta duplicada de Google Drive se movió fuera del perfil, no se detecta: usa el selector del sistema.
>
> Limitación conocida: la detección se probó con la estructura de carpetas de cada servicio en pruebas automáticas, no con cuentas reales en Mac/Windows (no hay cuentas en el CI). Si un servicio usa otra ruta en tu equipo, el selector del sistema siempre funciona; avísanos la ruta para añadirla.

## Qué ve la persona

- **Inicio**: sección «En tu nube» con los proyectos `.estudio` más recientes de las carpetas detectadas (o un mensaje honesto si no hay ninguna), y botón «Abrir desde la nube».
- **Barra superior → Nube**: «Abrir desde la nube…», «Guardar en la nube…» y «Guardar como…». También en el menú nativo (Archivo).
- **Diálogo de nube**: servicios a la izquierda, carpetas y proyectos a la derecha, migas de pan. Al guardar, si el nombre ya existe el botón dice «Reemplazar». Los archivos de iCloud que aún no se descargaron aparecen como «Sin descargar» y no se pueden abrir hasta que el sistema los baje.
- **Guardar** (⌘/Ctrl+S) escribe **en el mismo archivo** del que se abrió o donde se guardó por última vez; si el proyecto no tiene archivo aún, pregunta dónde. **Guardar como…** (⌘/Ctrl+⇧+S) siempre pregunta.

## Guardado atómico

`atomic_write` en `cloud.rs`:

1. Si ya hay conflicto, sale sin escribir.
2. Escribe un archivo temporal oculto **en la misma carpeta** (`.Nombre.estudio.<pid>-<n>.tmp`), lo sincroniza a disco (`fsync`).
3. Vuelve a comprobar el destino justo antes de reemplazar.
4. `rename` sobre el destino (atómico en el mismo volumen; reemplaza en Windows y Mac). En macOS/Linux sincroniza también la carpeta.

Un corte de luz o un fallo a mitad deja el archivo anterior intacto. Los temporales se borran en cualquier salida con error o conflicto. Los sincronizadores (iCloud, Dropbox…) ignoran archivos ocultos a medio escribir y solo ven el reemplazo final.

## Detección de conflicto

La **firma** de un archivo es (fecha de modificación en µs, tamaño). La app guarda la firma al abrir y tras cada guardado. Al guardar, Rust compara la firma actual con la esperada (`Expect::Same`):

- Distinta (otro equipo, otra app o el sincronizador lo cambiaron) → **no escribe** y devuelve `conflict`.
- El archivo ya no existe → también conflicto («ya no existe»).
- Además, al volver a la ventana (`focus` / `visibilitychange`) la app revisa la firma y muestra un aviso con **Recargar** o **Ignorar**, sin esperar a guardar.

Diálogo de conflicto (nunca se pisa nada sin elegir):

| Opción                                     | Qué hace                                                                       |
| ------------------------------------------ | ------------------------------------------------------------------------------ |
| Guardar mi versión como copia…             | Abre «Guardar como» en la misma carpeta; el proyecto pasa a vivir en la copia. |
| Descartar mis cambios y recargar           | Abre la versión del disco (solo si el archivo existe).                         |
| Reemplazar con mi versión / Volver a crear | Escribe con `Expect::Force`.                                                   |
| Cancelar                                   | No hace nada; los cambios siguen en la app (y en el autoguardado local).       |

Límite honesto: entre la segunda comprobación y el `rename` hay una ventana de microsegundos en la que un sincronizador podría escribir; no existe un reemplazo condicional atómico portable entre Mac y Windows. Los sincronizadores resuelven ese caso creando su propia «copia en conflicto», así que no se pierde el contenido de ninguna de las dos versiones.

## Permisos (modelo estricto intacto)

El alcance del plugin `fs` sigue vacío y no se agregaron permisos. Los comandos propios (`project_stat`, `project_read`, `project_write`, `cloud_list`, `cloud_scan`) solo aceptan:

- rutas `.estudio` (no ocultas) **dentro de una carpeta de nube detectada** (se comparan rutas reales, así un enlace simbólico no escapa de la raíz), o
- rutas que ya están en el alcance de `fs`: las elegidas en un diálogo del sistema o las que entrega el sistema al abrir un `.estudio`.

Listar carpetas (`cloud_list`/`cloud_scan`) solo se permite dentro de carpetas de nube y no sigue enlaces simbólicos. La interfaz no puede leer ni escribir otras rutas.

## Pruebas

- Rust (`cargo test`, 16 pruebas en `cloud.rs`): detección en estructuras de Mac y Windows, sin duplicados; autorización por raíz y enlaces simbólicos; guardado nuevo/reemplazo, conflicto por cambio, borrado y existencia, sin temporales sobrantes, fallo sin dañar el original; listados, placeholders de iCloud y escaneo.
- E2E (`e2e/nube.spec.ts` con `e2e/tauri-mock.ts`, que simula los comandos de Rust y los diálogos dentro de Chromium): carpetas detectadas, guardar en la nube y aparecer en Inicio, Guardar en el mismo archivo, abrir desde la nube, «Reemplazar», conflicto (sobrescribir / copia / recargar), aviso al volver a la ventana (cambio y borrado), sin carpetas, y que el navegador no cambia.
- Pendiente de verificar a mano en equipos reales: Gatekeeper/OneDrive «Archivos a petición» y iCloud con archivos sin descargar.
