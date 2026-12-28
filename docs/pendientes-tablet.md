# Pendientes: solicitudes de Jesús (2026-12-28)

Registradas, **sin implementar**. Se construyen en PR pequeños cuando cierre la puerta de la Fase 0 (v0.1.6 probada en
Mac y Windows, y `main` en verde). Los puntos 1 a 3 son solo para tablet; los puntos 4 a 7, para tablet y escritorio.
Los puntos 1 a 4 se revisaron contra `main` 79d0ed6; el 1 se actualizó, y los 5 a 7 se revisaron, contra 83d4102.

## 1. Anclar los paneles izquierdo y derecho, cada uno por separado (todos los modos)

**Hoy (con el PR #154):** los paneles van fijos en todos los modos y no se auto-ocultan. Un solo botón (también ☰ y
Ctrl/⌘+.) oculta los paneles, y esa elección se recuerda. Al ocultarlos queda una pestaña con nombre en cada borde. Es
decir, hoy todo está «anclado», sin control por lado. En escritorio y DeX solo se oculta el derecho.

**Qué significaría «anclar» (propuesta):** un control por lado en la cabecera del panel, de 48 px. Anclado = como hoy,
fijo. Desanclado = el cajón anterior a #154, que se abre desde la pestaña y se cierra al tocar el lienzo, porque la
petición de Jesús dice «desanclado, vuelve al comportamiento actual» refiriéndose a ese. Anclado por defecto, como pidió
Dani. El botón de ocultar sigue igual.

**Falta:** el control por lado, recordar cada lado (junto a `estudio.chrome.v1`), recuperar el cajón como opción,
el acomodo del lienzo en horizontal y vertical, DeX, y pruebas y capturas en claro y oscuro.

## 2. Vector: editar el relleno de una forma ya creada

**Ya existe.** Al seleccionar la forma, el panel «Apariencia» permite Ninguno, Sólido, Degradado (lineal, radial,
cónico; ángulo, colores, posiciones, agregar y quitar) y Motivo, con vista previa en el lienzo.

Comprobado en emulación táctil (1480×924): rectángulo creado con la herramienta, cambio a degradado, ángulo y color,
deshacer, rehacer, y guardar y reabrir el paquete `.estudio`. No probado en la tablet real.

Fuera de este pedido: las formas creadas en **Foto** solo tienen relleno sólido. En UI/Web hay sólido y degradado.

## 3. Vector: tamaño del degradado

**Falta.** El modelo (`Gradient`) solo tiene tipo, ángulo y paradas; el largo sale de la caja de la forma
(`gradientGeometry`).

**Propuesta:**

- Campo opcional `scale` (1 = como hoy), de 10 % a 400 %. Lineal: largo del eje. Radial: radio. Cónico: no aplica.
- Control «Tamaño» con deslizador, botones −/+ de 1 % y valor visible, con deshacer en un solo paso.
- Migración: `.estudio` v40 → v41 (ver «Formato»). Los proyectos anteriores se ven igual (sin campo = 100 %); una app anterior avisa que
  el archivo es de una versión más nueva en lugar de perder el tamaño.
- Tocar: `types.ts`, `vector.ts` (geometría), `project/check.ts` (hoy descartaría el campo), el panel y la exportación
  CSS (`ui/css.ts`, remapear paradas). Canvas, SVG, PDF y Lottie usan `gradientGeometry`; verificar cada uno.

El control de tamaño se muestra en tablet, como se pidió; escritorio respeta el valor guardado.

## 4. Vector: opacidad por color del degradado (tablet y escritorio)

**Falta en Vector.** El lienzo ya dibuja un color `#rrggbbaa` y el archivo lo acepta, pero el panel no deja elegirlo
(`ColorControl` sin `alpha`). UI/Web sí tiene alfa en sus paradas.

**Estado de las salidas con una parada transparente (revisado en `main` 79d0ed6):**

| Salida                       | Hoy                                                                                                    |
| ---------------------------- | ------------------------------------------------------------------------------------------------------ |
| Lienzo, PNG y demás imágenes | Usan el color tal cual; falta prueba de píxeles                                                        |
| `.estudio`                   | Lo conserva                                                                                            |
| CSS (UI/Web)                 | Lo conserva                                                                                            |
| SVG, lineal y radial         | Sale como `stop-color="#rrggbbaa"`; cambiar a `stop-opacity` por compatibilidad                        |
| SVG, cónico                  | No interpola el alfa entre paradas                                                                     |
| PDF                          | **Pierde la transparencia**; requiere máscara suave (`SMask`)                                          |
| Lottie                       | **Sale negro** (`parseHexColor` no lee 8 dígitos; visto en el código) y no escribe paradas de opacidad |
| Importar SVG                 | **Ignora `stop-opacity`**                                                                              |

**Propuesta:** guardar el alfa dentro del color de cada parada (`#rrggbbaa`). No necesita migración y los proyectos
actuales se ven igual. Se hace junto con el tamaño (punto 3), con una sola subida del formato (v41) por el campo
`scale`. Control de opacidad por parada en el panel, con vista previa y un solo paso de deshacer. Corregir las salidas
de la tabla, con una prueba por cada una. El PDF cónico y el borde con degradado seguirán saliendo en color sólido, como
hoy.

## 5. Foto: colores y degradados apilados sobre una capa (ambas versiones)

**Falta.** Los estilos de capa (`LayerFx`) solo tienen sombra, brillo exterior y trazo, uno de cada uno. Se puede
aproximar con capas aparte recortadas a la de abajo («recortar», modo de mezcla y opacidad), pero no es una pila dentro
de la capa. La herramienta Degradado pinta los píxeles.

**Propuesta:**

- `fx.overlays?: { id, enabled, opacity, paint: color | Gradient }[]`, de abajo arriba. Ausente = sin cambios.
- Cada elemento se recorta a lo visible de la capa, encima de su contenido y ajustes; sombra, brillo y trazo siguen
  igual. El degradado usa la caja de la capa, con el tamaño y la opacidad por parada de los puntos 3 y 4.
- En «Estilos de capa»: agregar color o degradado, subir, bajar, activar, opacidad y quitar, con un paso de deshacer por
  cambio. Para capas de pintura, texto, forma y trazado; no para capas de ajuste.
- El modo de mezcla por elemento no se pidió y queda fuera.
- Salidas: PNG y demás imágenes salen del lienzo; SVG necesita soporte nuevo; PDF rasteriza esa capa (como hoy con los
  estilos, ampliando la condición en `pdfvector.ts`); Lottie avisa. `project/check.ts` hoy descartaría el campo.

## 6. Vector: convertir texto en trazados (ambas versiones)

**Falta.** «Vectorizar capa…» solo acepta capas de pintura, así que no sirve para texto. `shapeToPath` solo convierte
formas. El lector de fuentes propio (`truetype.ts`) no extrae contornos ni lee OpenType CFF. Aparte, un aviso de
Símbolos menciona «Objeto ▸ Convertir en trazado», que no aparece en ningún menú.

**Propuesta:**

- «Convertir texto en trazados» crea una capa de trazado encima y **oculta el original**, en un solo paso de deshacer.
- Respeta fuente, tamaño, espaciado, interlineado, alineación, varias líneas, cuadro, giro, subrayado, color y texto
  sobre trazado, además de los estilos por tramo del punto 7.
- Dependencia nueva para leer contornos (`opentype.js`, licencia MIT). Sin cambio de formato.
- **Riesgo en tablet:** según el código, la app no busca fuentes en las carpetas de Android, y la fuente por defecto
  (Inter) va como WOFF2 variable. Hay que añadir `/system/fonts` e incluir Inter en TTF. Si no se encuentra el archivo
  de una fuente (o de su negrita o cursiva), se avisa y no se convierte.

## 7. Estilos por tramo dentro de un texto (ambas versiones)

**Falta.** `TextLayer` guarda un solo color, negrita, cursiva, subrayado, fuente, tamaño y espaciado para toda la capa.
Se escribe en un `textarea`, que no puede mostrar estilos mezclados.

**Propuesta:**

- `runs?: { start, end, color?, bold?, italic?, underline?, fontFamily?, fontSize?, letterSpacing? }[]`, sobre `text`,
  que sigue siendo texto plano. Lo que un tramo no define lo toma de la capa. Ausente = como hoy.
- Editor nuevo en el lienzo (texto enriquecido) con selección por dedo, S Pen, ratón y teclado; al escribir o borrar se
  ajustan los tramos.
- Tocar medidas y ajuste de línea, lienzo, texto sobre trazado, Motion, SVG (`tspan`), PDF (una fuente por tramo) y
  Lottie (hoy un estilo por capa: avisar).
- Es el punto más grande de la lista.

## Formato y orden de construcción

Una sola subida, `.estudio` v40 → v41, con tres campos opcionales: `Gradient.scale`, `fx.overlays` y
`TextLayer.runs`. Los proyectos actuales se ven igual y no hay que convertirlos. La opacidad por parada y el texto en
trazados no la necesitan. Todo debe entrar antes de publicar la versión que escriba v41.

1. Formato v41 y su validación.
2. Tamaño y opacidad del degradado.
3. Anclar paneles.
4. Colores y degradados apilados.
5. Estilos por tramo.
6. Texto a trazados (después del 5, para respetar los tramos).
