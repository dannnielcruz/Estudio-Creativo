# Selector de color

Un solo control de color para todos los modos: `apps/desktop/src/color/`. El campo de color del navegador
(`input` de tipo color) y `EyeDropper` están prohibidos; `noSystemPicker.test.ts` falla si vuelven.

## Cómo usarlo

```tsx
import { ColorControl } from "../color";

<ColorControl
  label="Relleno" // nombre accesible y título de la ventana
  value={layer.fill} // #rrggbb (o #rrggbbaa con alpha)
  onChange={(c) => preview(c)} // en vivo, como mucho una vez por fotograma
  onCommit={() => endPreview("Relleno")} // una vez por gesto: un solo paso de deshacer
  alpha // solo si el dato admite transparencia
  className="swatch fg" // opcional; sin ella es una muestra redonda
/>;
```

- `ColorPanel` (mismas propiedades, más `compact`) incrusta el selector dentro de otra superficie.
- `askColor({ label, value, onChange, onCommit })` de `color/store.ts` lo abre desde un menú.
- Solo hay una ventana abierta a la vez. Sin fijar, se cierra al tocar fuera o con Esc; con la chincheta
  se queda abierta mientras se dibuja. Se puede arrastrar por la cabecera y reducir.

## Contenido

Área de saturación y brillo, tono y opacidad; HEX, RGB, HSL y CMYK (solo en documentos CMYK); color
anterior y actual; recientes (del equipo), colores del proyecto, kit de marca y armonías; cuentagotas.

El cuentagotas es propio porque el del sistema no existe en Mac ni en Android: lee lienzos, SVG y fondos
de la app, no de otras ventanas.
