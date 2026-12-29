# ADR 0079: lo nuevo pide la Inter de la app

Las capas pedían «Inter», pero la app trae la fuente registrada como «Inter Variable». En un equipo sin Inter instalada el
lienzo dibujaba una letra de respaldo distinta en Mac, Windows y tablet.

- Lo que se crea desde ahora pide `'Inter Variable', Inter, system-ui, sans-serif` y se dibuja con la fuente de la app.
- Lo ya guardado conserva `Inter, system-ui, sans-serif` y se ve como hasta ahora: cambiarlo solo mueve saltos de línea
  (con Roboto, Inter es cerca de un 9 % más ancha). En el selector aparece como «Inter (del equipo)».
- «Pasar el proyecto a la Inter de la app» (selector de fuentes y buscador) lo cambia todo, con deshacer.
- No cambia el formato: es otro valor de `fontFamily`. Una versión anterior también trae «Inter Variable».
- En PDF, el texto queda como letras vectoriales solo si el equipo tiene Inter instalada, igual que antes.
