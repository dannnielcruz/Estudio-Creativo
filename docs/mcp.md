# Claude maneja la app: servidor MCP

`tools/mcp` es un servidor [MCP](https://modelcontextprotocol.io) local (stdio). Abre la versión web de la app
en un navegador sin ventana y trabaja sobre el documento real: lo que se ve y se exporta es lo mismo que en la
app, y el `.estudio` que guarda se abre en la Mac, Windows o la tablet. No necesita ningún equipo del usuario.

## Arrancarlo desde un hilo nuevo

```bash
pnpm install          # una vez por contenedor
```

El archivo `.mcp.json` del repo registra el servidor `estudio` para las sesiones que arrancan en la raíz del
repo (Claude Code pide aprobarlo la primera vez). Usa la carpeta `estudio-mcp/`, o la que diga
`ESTUDIO_CARPETA`.

Si la sesión no lo cargó (pasa cuando `pnpm install` se hizo después de arrancar), se usa igual sin
registrarlo, con una lista de pasos:

```bash
cat > /tmp/pasos.json <<'JSON'
[
  ["nuevo_proyecto", { "nombre": "Post", "width": 1080, "height": 1080 }],
  ["crear_capa", { "tipo": "texto", "centrar": "ambos", "props": { "text": "Hola", "fontSize": 160 } }],
  ["capturar", {}],
  ["guardar_proyecto", { "ruta": "post.estudio" }]
]
JSON
node tools/mcp/src/client.mjs estudio-mcp /tmp/pasos.json /tmp/capturas
```

En los argumentos, `"@1.capas.0.id"` toma ese campo del resultado del paso 1. Cada ejecución arranca de cero:
para seguir otro día, se abre el `.estudio` con `abrir_proyecto`.

## Herramientas

| Herramienta                                            | Para qué                                                                                        |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| `nuevo_proyecto`, `abrir_proyecto`, `guardar_proyecto` | Proyectos `.estudio` (también abre PSD, SVG e imágenes)                                         |
| `consultar`                                            | Proyecto, capas, mesas, selección, historial; datos de Video, Motion, UI/Web, Contenido y Marca |
| `crear_capa`, `editar_capa`                            | Texto, formas, imágenes, SVG, pintura y capas de ajuste (Revelado)                              |
| `cambiar_modo`, `historial`                            | Modos, deshacer y rehacer                                                                       |
| `buscar_comandos`, `ejecutar_comando`                  | Todos los comandos del buscador ⌘K                                                              |
| `funciones_del_modelo`, `aplicar_funcion`              | Funciones de `packages/document` (mesas, formatos, animación, pantallas, clips, marca)          |
| `importar_medios`                                      | Video, audio e imágenes a la línea de tiempo                                                    |
| `capturar`, `exportar`                                 | Ver el resultado y sacar PNG, JPG, WebP, PDF, TIFF, video, GIF, APNG, Lottie, HTML              |
| `interactuar`                                          | Clic, escribir, arrastrar y elegir archivos, para diálogos y lo que no tenga herramienta        |

## Seguridad

- Solo lee y escribe dentro de las carpetas pasadas con `--carpeta` (se resuelven los enlaces simbólicos).
- No sobrescribe ningún archivo, tampoco el `.estudio` original, salvo con `sobrescribir: true`.
- El navegador solo habla con el servidor local; sin internet (ni IA de imágenes ni cuentas en la nube).
- La interfaz de control (`tools/mcp/bridge`) no la importa la app: no está en la compilación de producción ni
  en los instaladores.
- Cada cambio de `aplicar_funcion`, `crear_capa` y `editar_capa` pasa por el validador de archivos antes de
  registrarse.

## Límites

- Solo tiene las fuentes incluidas en la app y las del contenedor, no las de la Mac del usuario. Un proyecto con
  fuentes propias se verá distinto aquí, aunque el archivo las conserva.
- No ve en vivo la app abierta del usuario: se comparte el archivo.
- Lo propio del escritorio (instalación, actualizaciones, varias ventanas) no se puede probar así.
- La exportación de video depende de los códecs del navegador del contenedor y puede salir en WebM.

## Para quien cambie la app

La prueba `e2e/mcp.spec.ts` recorre el caso completo (un post con tres versiones, exportar, guardar y reabrir).
El puente usa las mismas acciones y funciones que la interfaz; si una se renombra, `pnpm typecheck` lo avisa.
