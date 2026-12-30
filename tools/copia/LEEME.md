# estudio-copia-linux

Servidor MCP (stdio) para que un agente trabaje sobre una **copia** de un proyecto de Estudio Creativo en una máquina
Linux x86_64 aparte. No cambia el proyecto original: deja una propuesta firmada que la persona revisa en su app.

## Antes de ejecutarlo

Comprueba la huella que te dieron **aparte** del archivo: `sha256sum estudio-copia-linux-*.tar.gz`. Si no coincide, no
lo ejecutes.

Trae su propio Node, Chromium y puente. Del sistema solo necesita las bibliotecas habituales de Chromium (la lista
está en `chromium/deb.deps`).

## Configurarlo en el agente

Orden MCP: `/ruta/estudio-copia-linux-X.Y.Z/estudio-copia --folder /ruta/copias`

Herramientas: `project_open`, `project_summary`, `project_preview`, `project_propose`, `project_signing_key`.
Solo lee y escribe dentro de `--folder`, no abre puertos y el navegador interno no tiene salida a la red.

## Confiar en la firma

1. El agente llama a `project_signing_key` y entrega la clave pública (no es secreta).
2. La persona la añade en «Propuestas de agentes».
3. La clave privada vive en memoria (llavero del núcleo). Si la máquina se reinicia, se crea otra y hay que repetir los
   pasos 1 y 2.

**Si la máquina bloquea el llavero del núcleo** (por ejemplo, un contenedor que responde «Operation not permitted»), la
clave se guarda sin cifrar en `<carpeta de copias>/.firma/semilla-estudio-copia` (carpeta 700, archivo 600), se
conserva entre reinicios y `project_signing_key` lo avisa. No copies, envíes ni respaldes `.firma`: quien tenga ese
archivo puede firmar propuestas como este agente. Si se filtra, bórralo, quita la clave en la app y confía en la nueva.
Si los permisos quedan más abiertos, o hay un enlace simbólico, no se usa.

## Lo que no hace

Subtítulos automáticos, voz, IA de imagen, nube, publicación y exportación final: se hacen en la app. La vista previa
se parece a la de la app, sin garantizar píxeles iguales.
