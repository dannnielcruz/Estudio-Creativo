# 0076. Acceso local de agentes: permisos y canal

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

## Falta

- Video, PDF y TIFF no se exportan por aquí.
- Fase 3: el paquete de Linux con el que el agente trabaja sobre una copia y firma la propuesta. La revisión en la
  app ya está («Propuestas de agentes» en el buscador, también en tablet): ver cambios y antes/después, aplicar como
  una sola entrada de historial o descartar. La lista de claves de firma en las que se confía es de cada equipo
  (almacenamiento local de la app; las claves son públicas). Sin probar en una tablet real.

La identidad local no es fuerte: otro programa del mismo usuario que robe el secreto se haría pasar por el agente.
