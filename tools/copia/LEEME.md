# estudio-copia-linux

Servidor MCP (stdio) para que un agente trabaje sobre una **copia** de un proyecto de Estudio Creativo en una máquina
Linux x86_64 aparte. No cambia el proyecto original: deja una propuesta firmada que la persona revisa en su app.

## Instalarlo (una sola vez)

1. Comprueba la huella que te dieron **aparte** del archivo: `sha256sum estudio-copia-instalacion-*.tar.gz`. Si no
   coincide, no lo ejecutes.
2. Descomprímelo en una carpeta tuya que se conserve, por ejemplo `~/estudio-copia`:
   `mkdir -p ~/estudio-copia && tar -xzf estudio-copia-instalacion-*.tar.gz -C ~/estudio-copia --strip-components=1`
3. Orden MCP del agente: `~/estudio-copia/estudio-copia --folder /ruta/copias`

Trae su propio Node, Chromium y puente. Del sistema necesita `tar`, `unzip` y las bibliotecas habituales de Chromium
(la lista está en `runtime/chromium-*/deb.deps`).

## Actualizaciones

Cada vez que arranca, busca en segundo plano la última versión publicada en
`github.com/dannnielcruz/estudio-creativo-releases`. Solo la instala si el manifiesto está firmado con la llave de las
actualizaciones de la app (la clave pública está fija en `clave-publica.txt`), la descarga llega completa y no es más
vieja que la instalada. Si algo falla, sigue la que había. Se usa al **volver a arrancar** el servidor; las
herramientas lo avisan. Para forzarlo: `estudio-copia --update`. Lo ocurrido queda en `actualizacion.log`.

Dominios a los que necesita salida (HTTPS):

| Dominio                                | Para qué                                        |
| -------------------------------------- | ----------------------------------------------- |
| `github.com`                           | Preguntar por la versión nueva                  |
| `release-assets.githubusercontent.com` | Descargarla (GitHub redirige ahí)               |
| `objects.githubusercontent.com`        | Reserva: GitHub lo usó antes para las descargas |
| `nodejs.org`                           | Solo cuando cambia Node                         |
| `storage.googleapis.com`               | Solo cuando cambia Chromium                     |

Si uno está bloqueado, sigue la versión anterior y se dice cuál falta (en `estudio-copia --update`,
`actualizacion.log` y el aviso de `project_open`). Tu carpeta de copias y tu clave de firma no se tocan.

## Uso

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
