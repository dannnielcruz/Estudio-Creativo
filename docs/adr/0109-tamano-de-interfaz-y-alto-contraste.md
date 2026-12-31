# ADR 0109: Tamaño de la interfaz y alto contraste

## Decisión

- El tamaño (90, 100, 115 y 130 %) usa el zoom nativo de la ventana en Mac y Windows, y el `viewport` de la página en la
  tablet y el navegador. Así escala todo por igual (texto, iconos, paneles y medidas táctiles) sin tocar componentes.
- Cada tamaño respeta un mínimo de ventana útil: si no cabe, se aplica el mayor posible y se avisa en el menú Apariencia.
- El alto contraste es un juego de tokens (`contrast.css`) sobre los actuales, para claro y oscuro. Se activa a mano o
  solo, si el sistema lo pide (`prefers-contrast: more` o colores forzados).
- Son ajustes del equipo: no se guardan en el `.estudio`.

## Consecuencias

- La obra también se ve a ese tamaño en pantalla; el archivo y las exportaciones no cambian.
- `tools/design/contrast.mjs` comprueba 7:1 en texto y 3:1 en bordes en alto contraste.
