# 0076. Acceso local de agentes: permisos y canal

Estado: en construcción (fase 2 del MCP, solo lectura).

## Decisión

- Apagado por defecto: sin `server::Server::start` no existe ningún canal. No se abre ningún puerto de red.
- En Mac y Linux, un socket en una carpeta propia (0700, socket 0600). En Windows será una tubería con nombre.
- Permiso por agente, proyecto (id y ruta) y caducidad: leer 7 días, editar 8 horas. Se comprueba en cada petición.
- Del secreto solo se guarda la huella; el secreto irá al llavero del sistema y no se muestra nunca.
- Límites: 1 MB por petición, 60 llamadas por minuto, 8 conexiones. Registro local de 30 días o 5 MB, sin contenido.

`apps/estudio-mcp` es el programa que arranca el agente: MCP por stdio (SDK `rmcp`), lee el secreto del llavero y
reenvía al canal. Va aparte de la app para no cambiar sus compilaciones. Una herramienta: `project_summary`.

## Falta

- Incluir `estudio-mcp` en los instaladores (hoy solo se compila y prueba: `apps/estudio-mcp`) y que la app escriba su secreto en el llavero.
- La pantalla de emparejamiento, el indicador, la pausa y la revocación; conectar `Host` con la interfaz.
- Tubería con nombre en Windows. Nada de esto se ha probado en Mac ni Windows.

La identidad local no es fuerte: otro programa del mismo usuario que robe el secreto se haría pasar por el agente.
