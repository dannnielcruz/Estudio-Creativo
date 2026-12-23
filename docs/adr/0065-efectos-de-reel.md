# 0065. Efectos de reel en Video

Fecha: 2026-12-23. Estado: aceptada. (`.estudio` v39)

## Decisión

- Los efectos son propios y viven en el clip, como campos opcionales: `caption` (animación por palabra), `enter` (entrada), `loop` (bucle) y `beats` (golpes del audio). Las transiciones nuevas amplían `transition.type`.
- El punch-in no añade modelo: escribe fotogramas clave de escala, editables.
- Vista previa y exportación dibujan con la misma función, así que lo que se ve es lo que sale.
- Subtítulos por palabra: se usan los tiempos de `VClip.words` (Whisper local, ADR 0061, sin llave). Si el texto no cuadra con ellos, se reparten por el largo de cada palabra y la interfaz dice que son aproximados.
- Golpes: detección en el equipo (subidas de energía y periodo entre 60 y 180 pulsos por minuto). Se guardan en segundos del medio, así se mueven con el clip.
- GIF: se descomponen en cuadros (`gifuct-js`, MIT), porque un `<img>` dibujado en canvas no avanza.
- Sin `ctx.filter`: el WebView de macOS no lo admite.
- Ninguna plantilla, efecto ni música de plataformas. La música de biblioteca se agrega en la app de cada plataforma.

## Límites

Con curva de velocidad o invertido no se ubican golpes. La detección no sirve para audio sin pulso regular. Las zonas seguras son orientativas.
