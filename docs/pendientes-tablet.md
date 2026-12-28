# Pendientes de tablet: solicitudes de Jesús (2026-12-28)

Registradas, **sin implementar**. Son solo para tablet, salvo el punto 4, que va en tablet y escritorio. Se construyen en un PR pequeño cuando cierre la puerta de la Fase 0 (v0.1.6 probada en
Mac y Windows, y `main` en verde). Revisado contra `main` 79d0ed6.

## 1. Anclar los paneles izquierdo y derecho, cada uno por separado (todos los modos)

**Hoy en `main`:** en tablet los paneles son cajones que se cierran al tocar fuera (también el lienzo), al cambiar de
modo o al cambiar de interfaz. Solo Revelado tiene su panel fijo. En escritorio y DeX los paneles son fijos; el derecho
se puede ocultar y eso se recuerda.

**Con el cambio de paneles visibles de la v0.1.6 (en curso, sin revisar su código):** paneles fijos en todos los modos.
Revisar contra lo que entre a `main`.

**Faltaría:**

- Anclar/desanclar cada lado. Anclado: siempre visible, sin cerrarse al trabajar en el lienzo. Desanclado: el cajón de
  hoy.
- Botón en la cabecera de cada panel, de 48 px (dedo y S Pen).
- Preferencia recordada por lado (junto a `estudio.chrome.v1`).
- El lienzo cede el ancho del panel anclado, sin quedar tapado. Definir qué pasa en vertical con los dos anclados.
- DeX: mismo control, claro y oscuro.
- Pruebas: E2E de tablet (anclar, tocar lienzo, recargar) y capturas en ambos temas.

Propuesta: valor inicial = anclado en ambos lados, porque es lo que Dani pidió para la v0.1.6. «Desanclado» = el cajón
que se cierra solo de la v0.1.5, ya que el PR #154 cambia el comportamiento actual.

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
- Migración: `.estudio` v40 → v41. Los proyectos anteriores se ven igual (sin campo = 100 %); una app anterior avisa que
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
