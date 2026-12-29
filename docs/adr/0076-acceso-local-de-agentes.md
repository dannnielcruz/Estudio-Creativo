# 0076. Acceso local de agentes: permisos y canal

Estado: en construcción (fase 2 del MCP, solo lectura).

## Decisión

- Apagado por defecto: sin `server::Server::start` no existe ningún canal. No se abre ningún puerto de red.
- En Mac y Linux, un socket en una carpeta propia (0700, socket 0600). En Windows, una tubería con nombre solo para el usuario y sin clientes remotos.
- Permiso por agente, proyecto (id y ruta) y caducidad: leer 7 días, editar 8 horas. Se comprueba en cada petición.
- Del secreto solo se guarda la huella; el secreto va al llavero del sistema y no se muestra nunca.
- Límites: 1 MB por petición, 60 llamadas por minuto, 8 conexiones. Registro local de 30 días o 5 MB, sin contenido.

`apps/estudio-mcp` es el programa que arranca el agente: MCP por stdio (SDK `rmcp`), lee el secreto del llavero y
reenvía al canal. Va aparte de la app para no cambiar sus compilaciones. Dos herramientas de lectura:
`project_summary` y `project_preview` (JPEG de la página abierta, 2000 px como máximo).

- La app no guarda los proyectos como archivos propios, así que la ruta del permiso es siempre `biblioteca`. Para
  que una copia con el mismo id no herede el acceso, abrir un archivo retira los permisos de ese id.
- La pantalla («Agentes de IA» en el buscador) enciende el acceso, da permiso de lectura de 1 o 7 días, muestra el
  indicador, pausa, revoca y enseña el registro. Solo existe en la app de escritorio.
- Los instaladores de Mac y Windows incluyen `estudio-mcp` junto a la app (`scripts/build-mcp-bridge.mjs`, solo al
  publicar). En Windows el instalador cierra un `estudio-mcp.exe` abierto antes de reemplazarlo.

## Probado y sin probar

- En Linux, de punta a punta con la app empaquetada: emparejar, leer el resumen y la vista previa por MCP, pausar y revocar.
- Sin probar en Mac ni Windows: la tubería, el llavero (Mac puede pedir permiso la primera vez que `estudio-mcp`
  lea la clave, porque los instaladores no están firmados), la firma del programa y la actualización con él abierto.
- En Linux el llavero del núcleo necesita un llavero de sesión, como el que crea un inicio de sesión normal. Una
  máquina sin él (un agente en una VM sin sesión) no podrá emparejarse; hay que resolverlo antes de la fase 3.

## Falta

- Exportación (pide el permiso de exportar, todavía sin pantalla).
- Propuestas de cambios en la app (fase 3); hoy existe solo el formato (`packages/commands`).

La identidad local no es fuerte: otro programa del mismo usuario que robe el secreto se haría pasar por el agente.
