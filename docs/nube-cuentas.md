# Nube con cuentas (OAuth): Google Drive, OneDrive y Dropbox

Además de las [carpetas sincronizadas](nube-por-carpeta.md), la app de escritorio (y la tablet) puede **conectarse directamente** a tu cuenta de Google Drive, OneDrive o Dropbox para explorar sus carpetas, **abrir y guardar proyectos `.estudio`** e **importar** imágenes, SVG y medios de video al proyecto abierto. No hace falta instalar el cliente de escritorio de cada servicio.

Estado: **implementado y probado con proveedores simulados**; todavía no se ha probado con cuentas reales porque falta registrar la app en cada proveedor (ver la lista de abajo). Un servicio sin `client_id` registrado **no muestra su botón «Conectar …»**: no hay botones muertos. Si ninguno está registrado, la app solo ofrece las carpetas sincronizadas.

## iCloud Drive: se queda con la carpeta

Apple no ofrece una API de archivos para apps de terceros: CloudKit solo da acceso al contenedor propio de una app, no al iCloud Drive de la persona, y no existe OAuth para él. Por eso iCloud se sigue usando con su **carpeta sincronizada** (Mac: app iCloud Drive; Windows: iCloud para Windows), que ya soporta la Fase 5.

## Cómo funciona (y por qué es seguro)

- **OAuth 2.0 con PKCE** (RFC 7636) para apps de escritorio (RFC 8252): se abre el **navegador del sistema** (nunca una ventana embebida), la persona inicia sesión y acepta los permisos, y el proveedor redirige a un servidor local de un solo uso en `127.0.0.1` (puertos 53682–53685). Ese servidor solo acepta `GET /oauth/callback` con el `state` aleatorio exacto, atiende unos segundos y se cierra; el tiempo máximo es de 5 minutos y se puede cancelar.
- **Sin secretos en la app.** Solo lleva el `client_id` público de cada registro. (Google llama «secreto» al de las apps de escritorio pero lo documenta como no confidencial; es opcional aquí, ver más abajo.)
- **Tokens en el llavero del sistema** (Keychain en macOS, Administrador de credenciales en Windows). Solo se guarda el _refresh token_; el de acceso vive en memoria. La lista de cuentas (`cuentas.json`, en la carpeta de datos de la app) guarda nombre e identificador, **nunca tokens**. En Linux (no es objetivo de la app) los tokens solo viven en memoria.
- **Toda la red sale de Rust.** La interfaz web nunca ve un token ni habla con la red: pide listar/bajar/subir a comandos de Rust (`accounts.rs`, `remote.rs`, `oauth.rs`). **La CSP no cambió** (`connect-src` sigue sin dominios externos) y no se añadió ningún permiso a la capacidad de Tauri; `scripts/check-tauri-security.mjs` lo sigue verificando.
- **Superficie mínima.** Un comando solo actúa sobre cuentas conectadas; los identificadores se validan (sin rutas ni `..`); solo se **suben** archivos `.estudio` con nombre válido; las descargas tienen tope de 1 GB (el mismo del formato de proyecto).
- **Permisos mínimos pedidos:** Google `drive.readonly` + `drive.file`; Microsoft `Files.ReadWrite` + `offline_access` (consentimiento de la persona, sin administrador); Dropbox `files.metadata.read`, `files.content.read`, `files.content.write`, `account_info.read`.
- **Sesión caducada:** si el proveedor revoca o caduca el permiso, la app lo dice («La sesión de esta cuenta caducó») y ofrece **Volver a conectar**; no hay reintentos silenciosos. **Desconectar** borra el permiso del llavero y la cuenta de la lista (para revocarlo también en el proveedor: Google → Seguridad → Conexiones de terceros; Microsoft → account.microsoft.com/privacy/app-access; Dropbox → Configuración → Seguridad → Apps conectadas).

## Tablet Android

OneDrive y Dropbox usan el mismo inicio de sesión que el escritorio (navegador del sistema y redirección local, con las mismas direcciones registradas) y su permiso se guarda cifrado con Android Keystore (ADR 0077). El APK los compila con las mismas variables `ESTUDIO_MICROSOFT_CLIENT_ID` y `ESTUDIO_DROPBOX_CLIENT_ID`.

Google Drive va con la autorización propia de Android (ADR 0074): se elige la cuenta en una ventana de Google, sin navegador ni secretos, y la app no guarda ningún permiso. Explorar, abrir, importar y guardar funcionan igual que en escritorio. El selector de archivos de Android sigue sirviendo para usar Drive con su app instalada.

**Registro (una vez, ya hecho el 2026-12-29):** en el mismo proyecto de Google, **Clientes → Crear cliente → Android**, paquete `app.estudiocreativo.desktop` y SHA-1 de la llave de publicación `29:85:1C:E6:6B:39:23:88:94:5A:23:B7:CA:57:0C:66:C3:63:1C:06` (se obtiene de un APK publicado con `apksigner verify --print-certs`). Si cambia la llave, hay que cambiarla también en Google.

Al publicar la primera versión que lo traiga, actualizar la página pública y su política de privacidad (hoy dicen solo Mac y Windows).

Sin probar en la tablet real: la ventana de Google y Play Services. Las pruebas usan un sistema simulado.

## Qué se puede hacer

- **Nube → Abrir desde la nube…**, **Guardar en la nube…** (también desde Inicio) y **Importar desde la nube…**: el diálogo tiene «En este equipo» (carpetas sincronizadas) y «Cuentas en línea» (cuentas conectadas + «Conectar …»).
- **Guardar** (⌘/Ctrl+S) reescribe el mismo archivo de la nube. Cada servicio da una _revisión_ del archivo (Drive `version`, OneDrive `eTag`, Dropbox `rev`); se guarda la que se vio al abrir y al guardar se exige que siga igual. Si cambió (otro equipo, la web…), **no se pisa nada**: aparece el mismo diálogo de conflicto de la Fase 5 («cambió en la nube»): guardar mi versión como copia, recargar, sobrescribir o cancelar. Al volver a la ventana se avisa si el archivo cambió o desapareció.
- Subida **por partes** (Drive y OneDrive: sesión reanudable de 5 MiB por parte; Dropbox: sesión de subida), así los proyectos con medios de cientos de MB no se envían de golpe.
- **Importar** baja el archivo y lo entrega al espacio activo igual que arrastrarlo a la ventana (capa de imagen, SVG, medio de Video, imagen en un marco de UI).

### Límites honestos

- **Drive no tiene «guardar solo si no cambió»**: se comprueba la versión justo antes de subir; queda una ventana de milisegundos. OneDrive (`If-Match`) y Dropbox (`update` con `rev`, sin renombrar automático) sí lo hacen de forma atómica en el servidor.
- **Google Drive con el permiso mínimo `drive.file`**: la app puede _leer_ todo, pero solo _modificar_ los archivos que ella creó. Si abres un `.estudio` subido desde otro lado y pulsas Guardar, Google lo rechaza y la app lo explica (usa «Guardar en la nube» para dejar una copia). Pedir acceso total (`drive`) quitaría la limitación pero es un permiso más sensible; se decide al registrar la app.
- Los documentos nativos de Google (Docs, Hojas…) no se listan: no se pueden bajar tal cual.
- No se sincroniza ni se vigila en segundo plano: la app consulta al abrir, al guardar y al volver a la ventana.
- Sin cuentas reales no se ha probado: la política de «pantalla de consentimiento» de cada proveedor, los avisos de «app no verificada» y los límites de cuota.

## Lo que tienes que crear (registro de las apps)

El código ya está; falta **registrar la app en cada proveedor** y poner los identificadores. No hay que pagar nada para empezar (modo de pruebas). Nombre sugerido en los tres: «Estudio Creativo». Redirecciones (donde se pidan, **exactamente así**): `http://127.0.0.1:53682/oauth/callback`, `…:53683`, `…:53684`, `…:53685` (Microsoft usa `http://localhost/oauth/callback`).

### 1. Google Drive — consola de Google Cloud

1. console.cloud.google.com → proyecto nuevo «Estudio Creativo».
2. **APIs y servicios → Biblioteca** → habilita **Google Drive API**.
3. **Google Auth Platform → Comenzar** → nombre de la app, correo de soporte y de contacto, público **Externo**.
4. **Público (Audience)** → deja el estado en **Prueba** y, en **Usuarios de prueba**, agrega tu correo y el de cada persona que vaya a conectar. En este estado Google **caduca el permiso a los 7 días**: la app avisa y se reconecta con «Volver a conectar», sin perder el proyecto.
   - **Publicar app** (sin caducidad) aparece desactivado hasta completar **Marca (Branding)**: para apps externas Google exige [página principal y política de privacidad](https://support.google.com/cloud/answer/15549049) públicas en un dominio autorizado. Los textos están listos en [`sitio/`](sitio/index.md); todavía no están publicados.
5. **Acceso a los datos** → añade `…/auth/drive.readonly` y `…/auth/drive.file`.
6. **Clientes → Crear cliente → «App de escritorio»** (no pide redirecciones). Copia el **ID** y el **secreto** en ese momento: el secreto no se vuelve a mostrar. Google exige el secreto al canjear el código aunque se use PKCE, pero no lo considera confidencial en apps de escritorio.

`drive.readonly` es un permiso **restringido**. Sin verificación, Google muestra «Google no ha verificado esta app» (Configuración avanzada → Ir a Estudio Creativo; hay que marcar los dos permisos) y limita la app a 100 usuarios. Para uso propio entre pocas personas no se exige verificación.

Límites actuales: no se muestran «Compartidos conmigo» ni las unidades compartidas como raíz, y solo se pueden sobrescribir archivos creados por la app.

### 2. OneDrive / Microsoft — centro de administración de Microsoft Entra

1. entra.microsoft.com (una cuenta Microsoft personal sin directorio ya no puede registrar apps: antes hay que crear la [cuenta gratuita de Azure](https://azure.microsoft.com/en-us/pricing/purchase-options/azure-account), que pide tarjeta para verificar identidad y no cobra) → **Registros de aplicaciones → Nuevo registro**.
2. **Tipos de cuenta compatibles:** «Cuentas en cualquier directorio organizativo **y cuentas personales de Microsoft**».
3. **URI de redirección:** plataforma **«Aplicaciones móviles y de escritorio»** → `http://localhost/oauth/callback` (Microsoft ignora el puerto, pero la ruta debe coincidir).
4. **Autenticación → Permitir flujos de cliente público: Sí.**
5. **Permisos de API → Microsoft Graph → Permisos delegados:** `Files.ReadWrite` y `offline_access` (no requieren administrador).
6. Copia el **Id. de aplicación (cliente)**. (Opcional más adelante: «verificación de editor» para quitar el aviso de «no verificada» a cuentas de empresa.)

### 3. Dropbox — dropbox.com/developers/apps

1. **Create app → Scoped access → Full Dropbox** (hace falta para explorar todas tus carpetas; «App folder» limitaría la app a una sola carpeta) → nombre único (p. ej. «Estudio Creativo Dani»).
2. Pestaña **Permissions:** activa `files.metadata.read`, `files.content.read`, `files.content.write`, `account_info.read` → **Submit**.
3. Pestaña **Settings → Redirect URIs:** agrega las 4 direcciones `http://127.0.0.1:5368x/oauth/callback` y pulsa **Add** en cada una. Dropbox exige coincidencia exacta.
4. Copia la **App key** (no hace falta el «App secret» y no debe ir en la app). En modo «Development» el límite de usuarios es bajo; para más hay que solicitar «Apply for production».

### 4. Poner los identificadores

Son públicos, no son contraseñas. En GitHub: repositorio → **Settings → Secrets and variables → Actions → pestaña Variables → New repository variable** (el repo sigue privado):

| Variable                       | Valor                                    |
| ------------------------------ | ---------------------------------------- |
| `ESTUDIO_GOOGLE_CLIENT_ID`     | ID de cliente de Google                  |
| `ESTUDIO_GOOGLE_CLIENT_SECRET` | secreto del cliente de escritorio        |
| `ESTUDIO_MICROSOFT_CLIENT_ID`  | Id. de aplicación (cliente) de Microsoft |
| `ESTUDIO_DROPBOX_CLIENT_ID`    | App key de Dropbox                       |

Los flujos `desktop-build.yml` y `release.yml` las pasan al compilar (valor vacío = ese servicio no muestra su botón). **No cuesta nada ahora:** no se ha lanzado ninguna compilación de instaladores en este cambio; la siguiente versión de prueba las incluirá sola. Para probar en local: `ESTUDIO_DROPBOX_CLIENT_ID=… pnpm tauri:dev` (las variables en tiempo de ejecución tienen prioridad sobre las compiladas).

## Pruebas

- **Rust** (`cargo test`, 35 pruebas): PKCE con el vector del RFC 7636, URL de autorización (alcances mínimos, sin secreto), servidor local (ignora peticiones ajenas o con otro `state`, cancelación, tiempo agotado), flujo completo conectar→llavero→renovar token→reintentar tras 401, sesión caducada, desconectar; y por proveedor con un servidor HTTP simulado: listar con páginas y filtros, estadísticas, descarga, subida por partes (se verifica que las partes se concatenan en orden), conflictos por revisión y por nombre, validaciones de identificadores y nombres, cabeceras ASCII de Dropbox.
- **E2E** (`e2e/nube-cuentas.spec.ts`, con el backend simulado de `e2e/tauri-mock.ts`): conectar/cancelar, botón oculto cuando falta registrar la app, guardar y reescribir, abrir, «Reemplazar», conflicto (copia/sobrescribir), aviso al volver a la ventana, importar una imagen, sesión caducada y desconectar.
- Pendiente a mano con cuentas reales: el inicio de sesión de punta a punta en Mac y Windows (navegador, llavero), y la cuota/consentimiento de cada proveedor.
