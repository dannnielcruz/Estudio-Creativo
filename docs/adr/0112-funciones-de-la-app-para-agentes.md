# 0112. Funciones de la app para agentes

**Estado:** aceptada (31 dic 2026). Amplía el ADR 0080.

## Contexto

Los comandos de datos (`doc.set`, `doc.insert`, `doc.remove`) no alcanzan para lo que se calcula: filtros, pintura,
booleanas, análisis de video o modelos locales. Dani pidió que los agentes puedan usar todo lo de la app, siempre
sobre una copia.

## Decisión

- Una sola herramienta, `project_run {action, params}`, sobre un catálogo (`apps/desktop/src/agent/actions.ts`) que
  llama a las mismas funciones que la interfaz. Añadir una función no cambia la lista de herramientas, así que el
  cliente de Sky solo tiene que aprobarla una vez.
- Corre igual en la app en vivo y en la copia del paquete Linux. En vivo queda como un paso del historial con el
  nombre del agente.
- Importar lee solo de una carpeta que la persona elige (en vivo) o de la carpeta del paquete (copia): nombre suelto,
  sin salir de ella, hasta 100 MB. En vivo lee Rust; lo que el agente mande como contenido se descarta.
- Un proyecto creado por el agente es un archivo nuevo: no necesita copia y el permiso pasa a él.
- Exportar añade PDF, SVG y video. Sigue sin pisar archivos.
- Las propuestas solo llevan comandos de datos: si la copia cambió con funciones, se guarda con `project_save`.

## Consecuencias

El paquete de copia incluye el modelo de cielo y personas, y crece. Un video largo puede tardar más que el límite de
la petición (10 minutos). Publicar, enviar, gastar y cambiar cuentas siguen fuera.

Cada función declara además un contrato estricto (`actionSchemas.ts`): un nombre fuera de la lista, un argumento de más o
fuera de rango se rechazan antes de ejecutar, y el catálogo publica ese contrato. Fuentes y perfiles de color del equipo y
la biblioteca de preajustes no se tocan desde la app en vivo.

Sobre su copia, el agente puede quitar el candado de una capa (como en la interfaz); cambiar el contenido de una capa
bloqueada sin quitarlo antes se sigue rechazando.

**Subtítulos en la copia.** El paquete lleva `estudio-voz` (`apps/estudio-voz`), que comparte con la app el código de
transcripción (`speech_core.rs`) y los modelos con la misma huella. La página manda el audio al servidor del paquete;
el modelo se descarga una vez desde la dirección fija de la app. En la app en vivo el agente sigue sin descargar modelos.
