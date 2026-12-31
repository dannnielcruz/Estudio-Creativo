# 0080. Acceso local de agentes: permisos y canal

Estado: en construcción (fase 2 del MCP: nada cambia el proyecto).

## Decisión

- Apagado por defecto: sin `server::Server::start` no existe ningún canal. No se abre ningún puerto de red.
- En Mac y Linux, un socket en una carpeta propia (0700, socket 0600). En Windows, una tubería con nombre solo para el usuario y sin clientes remotos.
- Permiso por agente, proyecto (id y ruta) y caducidad: leer 7 días, editar 8 horas. Se comprueba en cada petición.
- Del secreto solo se guarda la huella; el secreto va al llavero del sistema y no se muestra nunca.
- Límites: 1 MB por petición, 60 llamadas por minuto, 8 conexiones. Registro local de 30 días o 5 MB, sin contenido.

`apps/estudio-mcp` es el programa que arranca el agente: MCP por stdio (SDK `rmcp`), lee el secreto del llavero y
reenvía al canal. Va aparte de la app para no cambiar sus compilaciones. Herramientas:
`project_summary`, `project_preview` (JPEG de la página abierta, 2000 px como máximo) y `project_export`.

- La app no guarda los proyectos como archivos propios, así que la ruta del permiso es siempre `biblioteca`. Para
  que una copia con el mismo id no herede el acceso, abrir un archivo retira los permisos de ese id.
- La pantalla («Agentes de IA» en el buscador) enciende el acceso, da permiso de lectura de 1 o 7 días, muestra el
  indicador, pausa, revoca y enseña el registro. Solo existe en la app de escritorio.
- Los instaladores de Mac y Windows incluyen `estudio-mcp` junto a la app (`scripts/build-mcp-bridge.mjs`, solo al
  publicar). En Windows el instalador cierra un `estudio-mcp.exe` abierto antes de reemplazarlo.

## Probado y sin probar

- En Linux, de punta a punta con la app empaquetada: emparejar, leer el resumen y la vista previa por MCP, exportar un PNG, pausar y revocar.
- Sin probar en Mac ni Windows: la tubería, el llavero (Mac puede pedir permiso la primera vez que `estudio-mcp`
  lea la clave, porque los instaladores no están firmados), la firma del programa y la actualización con él abierto.
- En Linux el secreto va al llavero de usuario del núcleo (`src-tauri/src/agents/secret.rs`): en memoria, nunca en
  disco, legible solo por procesos del mismo usuario, también sin llavero de sesión. Se vacía al reiniciar y hay que
  emparejar otra vez. Si el núcleo no tiene llaveros (algunos contenedores lo prohíben), no se puede emparejar.

## Exportar

Permiso aparte (8 horas). La persona elige la carpeta en el diálogo del sistema; la interfaz dibuja la imagen y Rust
la escribe ahí (PNG o JPG, 50 MB, sin rutas en el nombre, sin pisar, temporal que se borra si falla), volviendo a
comprobar el permiso antes de publicar el archivo. Una a la vez y 10 por hora.

## Copia para otra máquina (fase 3)

- **Sacarla.** «Propuestas de agentes» → «Sacar una copia para un agente…». Antes de generar nada se lista el proyecto,
  las imágenes, los medios (nombre y tamaño), las fuentes que viajan y las que no.
- **`estudio-copia-linux`** (`tools/copia`, `node tools/copia/build.mjs` en Linux x86_64): servidor MCP por stdio, una
  página sin interfaz de la app (`apps/desktop/copy.html`, mismo código de apertura, comandos, vista previa y firma),
  Chrome Headless Shell y Node oficiales fijados por huella (`runtime.json`), y el puente.
- **Instalación y actualización.** La primera vez se entrega en privado la instalación completa con su SHA-256. Después
  «Publicar versión» sube al repositorio público la actualización (solo código propio y dependencias de licencia libre,
  con `AVISOS.txt`) y un manifiesto firmado con la llave del actualizador de la app. Node y Chromium no se
  redistribuyen: se bajan de sus sitios oficiales si cambian. Dani aprobó hacerlo público (31 dic 2026); antes el
  paquete era solo privado. La instalación rechaza firmas ajenas, descargas incompletas y versiones más viejas, cambia
  de versión con un enlace atómico y no toca la carpeta de copias ni la clave.
- **Aislamiento.** Solo una carpeta; nombres sueltos; no pisa archivos; sin puertos; el navegador no resuelve nombres y
  cualquier petición que no sea la página o la copia abierta se corta.
- **Firma.** `estudio-mcp --signing-seed` guarda la clave en el llavero del núcleo. Se pierde al reiniciar y la persona
  tiene que confiar en la nueva.
- **Sin llavero.** La máquina de Sky bloquea `keyctl` (EPERM). Dani pidió un respaldo: archivo sin cifrar en
  `.firma/` (700/600, sin enlaces, rechazado si está más abierto) dentro de la carpeta de copias, solo cuando el
  llavero falla, con aviso en la respuesta de la herramienta. Riesgo asumido: quien lea o copie esa carpeta puede
  firmar como el agente; se corta quitando la clave en la app.
- La relee quien la recibe: la app vuelve a validar firma, proyecto, comandos y conflictos.

## Regla de la copia (31 dic 2026)

Pedida por Dani: un agente que parte de un proyecto trabaja siempre en una copia, y en esa copia puede hacer lo que
necesite, incluido borrar contenido y exportar.

- **Paquete de copia.** `project_apply` cambia una copia en memoria, `project_save` la escribe como `.estudio` nuevo
  con **otro id** (abrirlo en la app no pisa el proyecto de la biblioteca) y sin vínculos a archivos externos, y
  `project_export` saca PNG o JPG. Todo archivo se crea sin sobrescribir. Sustituye la condición anterior de exportar
  solo desde Mac, Windows o tablet; la paridad de píxeles sigue sin garantizarse. La propuesta queda como opción.
- **Edición general.** `doc.set`, `doc.insert` y `doc.remove` llegan a cualquier dato del documento. Cada cambio pasa
  por `validateDocument` y se rechaza si el formato descartaría o recortaría algo. No escribe imágenes, medios, voz,
  rutas de archivos ni el id. Publicar, enviar, gastar y cambiar cuentas siguen sin existir.
- **App en vivo.** Al dar permiso, la app crea una copia (otro id, «… — copia de <agente> <fecha>», sin vínculos a
  archivos), la abre en otra pestaña y ata el permiso a ella; el original no se vuelve a escribir. Además, la interfaz
  solo atiende a un agente sobre una copia que ella misma hizo. `project_edit` cambia la copia (permiso de 8 horas) y
  cada cambio es un paso de deshacer con el nombre del agente. Las copias quedan en la biblioteca local y ocupan lo que
  ocupe el proyecto sin los medios, que se comparten; en la tablet no hay agentes en vivo.
- **Funciones nuevas.** `apps/desktop/src/search/agentes-cobertura.test.ts` falla si una función del buscador no
  declara cómo llega un agente a ella o por qué no, y `edit.test.ts` si el documento gana una sección sin declarar.

## Falta

- Video, PDF y TIFF no se exportan por aquí.
- La copia para agentes en una tablet, Mac y Windows reales está sin probar.

La identidad local no es fuerte: otro programa del mismo usuario que robe el secreto se haría pasar por el agente.
