# Pendientes: solicitudes de Jesús (2026-12-28)

Registradas, **sin implementar**. Se construyen en PR pequeños cuando cierre la puerta de la Fase 0 (v0.1.6 probada en
Mac y Windows, y `main` en verde). Los puntos 1 a 3 son solo para tablet; los puntos 4 a 7, para tablet y escritorio.
Los puntos 1 a 4 se revisaron contra `main` 79d0ed6; el 1 se actualizó, y los 5 a 7 se revisaron, contra 83d4102.

## 1. Anclar los paneles izquierdo y derecho, cada uno por separado (todos los modos)

**Hecho** (ADR 0073), probado solo en emulación. Cada panel tiene el botón «Anclado / Anclar» en su cabecera. Desanclado
se esconde al tocar el lienzo y vuelve con la pestaña del borde o deslizando desde él. Se recuerda por lado. Funciona en la
tablet (horizontal y vertical) y en DeX.

Para probar en la Galaxy Tab S9 Ultra:
1. En Vector, toca «Anclado» arriba del panel derecho: el botón pasa a «Anclar».
2. Toca o dibuja en el lienzo: el panel se esconde y queda la pestaña «Capas y propiedades».
3. Toca la pestaña, o desliza desde el borde derecho, para abrirlo.
4. Cierra la app y ábrela: sigue desanclado. Toca «Anclar» para dejarlo fijo.
5. En Video repite con el panel izquierdo («Medios») y comprueba que el derecho no cambia.
6. Repite con tema oscuro, en vertical y en DeX.

## 2. Vector: editar el relleno de una forma ya creada

**Ya existe.** Al seleccionar la forma, el panel «Apariencia» permite Ninguno, Sólido, Degradado (lineal, radial,
cónico; ángulo, colores, posiciones, agregar y quitar) y Motivo, con vista previa en el lienzo.

Comprobado en emulación táctil (1480×924): rectángulo creado con la herramienta, cambio a degradado, ángulo y color,
deshacer, rehacer, y guardar y reabrir el paquete `.estudio`. No probado en la tablet real.

Fuera de este pedido: las formas creadas en **Foto** solo tienen relleno sólido. En UI/Web hay sólido y degradado.

## 3. Vector: tamaño del degradado

**Hecho** (falta subir la versión del formato), probado solo en emulación. En la tablet y DeX, el editor del degradado
lineal o radial tiene «Tamaño» de 10 a 400 % (100 % = justo la forma), con deslizador, número y botones de 1 %. Se ve en
el lienzo y sale igual en SVG, PDF, Lottie y CSS. En escritorio no hay control, pero el valor guardado se respeta.

Para probar en la Galaxy Tab S9 Ultra: dibuja una forma, pon Relleno en Degradado, mueve «Tamaño», ajusta con − y +,
deshaz, rehaz, guarda y vuelve a abrir.

## 4. Vector: opacidad por color del degradado (tablet y escritorio)

**Hecho.** Cada color del degradado tiene su opacidad de 0 a 100 %. Se guarda dentro del color (`#rrggbbaa`), sin cambio
de formato. SVG (salida e importación, con `stop-opacity`), PDF (máscara suave) y Lottie la respetan. En PDF, un
degradado cónico o un borde con paradas transparentes sale como imagen, y en Lottie el borde con degradado sigue siendo
de un solo color. Probado en emulación; falta la tablet real.

## 5. Foto: colores y degradados apilados sobre una capa (ambas versiones)

**Hecho** (falta subir la versión del formato), probado solo en emulación. En «Estilos de capa» → «Colores y degradados»
se apilan hasta 16 colores o degradados sobre la capa, sin cambiar su silueta. Cada uno se activa, se ordena, se quita y
tiene su opacidad. Se ve en el lienzo y en PNG, SVG y PDF (la capa sale como imagen en PDF). Lottie no los admite y avisa.
No aplica a capas de ajuste.

Para probar (tablet y escritorio): en Foto, selecciona una capa, abre «Estilos de capa», toca «+ Color» y «+ Degradado»,
cambia el orden con las flechas, apaga uno, baja la opacidad, deshaz, rehaz, guarda, reabre y exporta.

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
