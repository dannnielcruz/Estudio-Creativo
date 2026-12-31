# Guía para el agente

Trabajas sobre una copia en memoria. El archivo que abres no cambia: guarda con `project_save` y exporta con
`project_export`. Los ids (`ID` en los ejemplos) salen de `project_summary`.

## Herramientas

| Herramienta           | Ejemplo de argumentos                                                       |
| --------------------- | --------------------------------------------------------------------------- |
| `project_open`        | `{"file":"trabajo.estudio"}`                                                |
| `project_summary`     | `{}` · `{"path":["layers",{"id":"ID"}]}` · `{"path":["timeline","tracks"]}` |
| `project_preview`     | `{"maxSize":800}`                                                           |
| `project_apply`       | `{"commands":[{"type":"layer.rename","layerId":"ID","name":"Fondo"}]}`      |
| `project_run`         | `{}` (catálogo) · `{"action":"imagen.filtro","params":{"filter":"invert"}}` |
| `project_save`        | `{}`                                                                        |
| `project_export`      | `{"format":"png","name":"salida"}`                                          |
| `project_propose`     | `{"name":"cambios"}` (solo lo hecho con `project_apply`)                    |
| `project_signing_key` | `{}`                                                                        |

Formatos: `png`, `jpg`, `pdf`, `svg`, `psd`, `video`, `tiff`, `web`, `eps`, `html`, `carrusel`, `paginas`, `audio`,
`gif`, `rive`. `html` y `rive` necesitan pantallas de UI / Web; `carrusel`, un carrusel.

## Comandos (`project_apply`)

```json
[
  { "type": "layer.rename", "layerId": "ID", "name": "Fondo" },
  { "type": "layer.setVisible", "layerId": "ID", "visible": false },
  { "type": "layer.setOpacity", "layerId": "ID", "opacity": 0.5 },
  { "type": "layer.setBlendMode", "layerId": "ID", "blendMode": "multiply" },
  { "type": "layer.setPosition", "layerId": "ID", "x": 20, "y": 40 },
  { "type": "layer.reorder", "layerId": "ID", "toIndex": 0 },
  { "type": "layer.addText", "text": "Hola", "x": 10, "y": 10, "fontSize": 48, "color": "#000000" },
  { "type": "doc.set", "path": ["layers", { "id": "ID" }, "text"], "value": "Texto nuevo" },
  { "type": "doc.set", "path": ["layers", { "id": "ID" }, "locked"], "value": true },
  {
    "type": "doc.set",
    "path": ["layers", { "id": "ID" }, "fx"],
    "value": { "shadow": { "enabled": true, "color": "#000000", "opacity": 0.5, "dx": 4, "dy": 4, "blur": 8 } }
  },
  { "type": "doc.set", "path": ["layers", { "id": "ID" }, "adjustments"], "value": { "exposure": 0.5, "contrast": 20 } },
  {
    "type": "doc.insert",
    "path": ["artboards"],
    "value": { "id": "mesa-2", "name": "Mesa 2", "x": 1200, "y": 0, "width": 1080, "height": 1080 }
  },
  { "type": "doc.insert", "path": ["groups"], "value": { "id": "grupo-1", "name": "Grupo" } },
  { "type": "doc.set", "path": ["layers", { "id": "ID" }, "groupId"], "value": "grupo-1" },
  { "type": "doc.remove", "path": ["layers", { "id": "ID" }] }
]
```

`doc.set`, `doc.insert` y `doc.remove` sirven para cualquier dato del proyecto: formas, trazados y nodos, degradados,
pistas y clips (`timeline`), animaciones (`timeline.comps`), pantallas, componentes y prototipos (`ui`), carruseles y
calendario (`content`) y marca (`brand`). Para duplicar una capa, léela con `path` e insértala con otro `id`. Pide la
forma de cada dato con `project_summary` y `path`; lo que el formato no acepte tal cual se rechaza sin cambiar nada.

## Funciones (`project_run`)

Sin `layerId` se usa la capa activa. Los puntos van en coordenadas del documento. El catálogo (`project_run` sin
`action`) trae el contrato exacto de cada una.

```jsonl
{"action":"proyecto.nuevo","params":{"name":"Cartel","width":1080,"height":1920,"background":"#ffffff"}}
{"action":"archivo.importar","params":{"file":"foto.jpg"}}
{"action":"seleccion.crear","params":{"shape":"rect","x":10,"y":10,"width":200,"height":100}}
{"action":"seleccion.ajustar","params":{"op":"feather","px":4}}
{"action":"seleccion.canal","params":{"op":"save","name":"zona"}}
{"action":"imagen.rellenar","params":{"layerId":"ID","op":"surroundings"}}
{"action":"imagen.degradado","params":{"layerId":"ID","from":{"x":0,"y":0},"to":{"x":500,"y":0},"color":"#000000","color2":"#ff0000"}}
{"action":"imagen.deformar","params":{"layerId":"ID","op":"skew","skewX":8}}
{"action":"imagen.licuar","params":{"layerId":"ID","strokes":[{"points":[{"x":50,"y":50},{"x":90,"y":70}],"size":80}]}}
{"action":"imagen.recortar","params":{"x":0,"y":0,"width":800,"height":800}}
{"action":"imagen.vectorizar","params":{"layerId":"ID"}}
{"action":"imagen.filtro","params":{"layerId":"ID","filter":"invert"}}
{"action":"imagen.pintar","params":{"layerId":"ID","strokes":[{"points":[{"x":10,"y":10},{"x":90,"y":40}],"size":10,"color":"#00ff00"}]}}
{"action":"imagen.retocar","params":{"layerId":"ID","tool":"clone","points":[{"x":120,"y":60}],"source":{"x":20,"y":20}}}
{"action":"imagen.retocar","params":{"layerId":"ID","tool":"pattern","pattern":"puntos","points":[{"x":20,"y":20},{"x":80,"y":20}]}}
{"action":"imagen.retocar","params":{"layerId":"ID","tool":"history","step":0,"points":[{"x":20,"y":20},{"x":80,"y":20}]}}
{"action":"imagen.patron","params":{"op":"fill","layerId":"ID","pattern":"cuadros"}}
{"action":"imagen.capa","params":{"layerId":"ID","op":"mask-reveal"}}
{"action":"imagen.tamano","params":{"op":"canvas","width":1200,"height":1200}}
{"action":"vector.combinar","params":{"layerIds":["ID","ID2"],"op":"union"}}
{"action":"vector.trazado","params":{"layerIds":["ID"],"op":"text-to-paths"}}
{"action":"vector.organizar","params":{"layerIds":["ID","ID2"],"op":"align","mode":"left"}}
{"action":"vector.envoltura","params":{"layerIds":["ID"],"bend":0.6}}
{"action":"vector.cortar","params":{"layerId":"ID","nodes":[{"sub":0,"idx":1}]}}
{"action":"vector.generativa","params":{"kind":"espiral"}}
{"action":"vector.constructor","params":{"layerIds":["ID","ID2"],"points":[{"x":20,"y":20},{"x":90,"y":90}]}}
{"action":"vector.pintar","params":{"layerIds":["ID"],"at":{"x":20,"y":20},"color":"#00ff00"}}
{"action":"archivo.importar","params":{"file":"foto.jpg","post":"foto"}}
{"action":"video.anadir","params":{"mediaId":"ID","at":0}}
{"action":"video.quitar-silencios","params":{"clipId":"ID"}}
{"action":"video.vertical-auto","params":{}}
{"action":"video.recortar-persona","params":{"clipId":"ID"}}
{"action":"video.subtitulos","params":{"language":"es"}}
{"action":"video.golpes","params":{"every":2}}
{"action":"video.estabilizar","params":{"clipId":"ID"}}
{"action":"video.congelar","params":{"time":1.5,"seconds":2}}
{"action":"video.seguir","params":{"clipId":"ID","time":0,"x":0,"y":0}}
{"action":"video.sticker","params":{"id":"estrella","time":1}}
{"action":"revelado.seleccionar","params":{"layerId":"ID","subject":"sky"}}
```

`video.subtitulos` escucha el montaje con el mismo motor de la app. La primera vez descarga el modelo de voz
(`base`, 57 MB, o `small`, 181 MB) desde huggingface.co; el audio no sale del equipo. Si no hay red, pon el archivo del
modelo en la carpeta `modelos` de la instalación (el aviso dice cuál) o importa un `.srt` con `archivo.importar`. Para importar, el
archivo tiene que estar en la carpeta de copias (imagen, SVG, EPS, video, audio, `.srt`, fuente `.ttf`/`.otf`, `.icc`,
`.xmp`, RAW o PSD).

## Perfil y calendario

`archivo.importar` con `post` mete una imagen en la cuadrícula del perfil. La fecha, la red y el aviso se ponen con
`project_apply` (`content › profile › posts › {id} › at`, `network`, `remind` en minutos). `project_export` saca
`calendario` (`.ics`, con los recordatorios), `paquete` (imágenes y textos de cada publicación con fecha) y `perfil`
(la cuadrícula en PNG). Publicar lo hace la persona.

## Lo que no se puede

Grabar voz; publicar, enviar, gastar, cambiar cuentas e IA externa o de pago.
