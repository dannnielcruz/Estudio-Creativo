# Escuela: aprender Estudio con un maestro dentro de la app

Objetivo: que cualquiera aprenda a editar fotos, dibujar vectores, revelar, animar, diseñar interfaces y armar una marca **practicando dentro de la propia app**, sin tours ni videos. Funciona sin internet y recuerda por dónde vas.

## Cómo se siente

1. **Escuela** (botón en la barra superior, tarjeta en Inicio, `⌘K → escuela`): catálogo de cursos por disciplina con tu progreso.
2. Eliges una **lección**. Primero una pantalla corta de **teoría** (qué vas a aprender y por qué: composición, color, tipografía…).
3. Se abre un **proyecto de práctica** ya preparado en el espacio correcto. El **maestro** aparece como una tarjeta flotante con el paso actual.
4. Cada paso **detecta cuando lo cumples** (leyendo el proyecto: capas nuevas, herramienta activa, ajustes…) y pasa solo al siguiente con una marca ✓. Si te atoras: **Pista** (y señala con un pulso el botón correcto), **Ya lo hice** (salta el paso) y **Atrás**.
5. Al final: resumen de lo aprendido, lección marcada, sugerencia de la siguiente.

El maestro nunca bloquea la app: puedes explorar, deshacer, cambiar de espacio; el paso espera.

## Estructura de contenido

```
Curso (espacio, nivel, descripción)
 └─ Lección (meta, minutos, teoría[], proyecto de práctica, pasos[], resumen[])
     └─ Paso (instrucción, por qué, pista, objetivo visual opcional, done(ctx))
```

- Los cursos viven en `apps/desktop/src/school/courses/*.ts` como datos tipados; añadir uno = crear un archivo y registrarlo en `courses/index.ts`.
- `done(ctx)` recibe `{ app, doc, base }`: el estado de la app, el proyecto actual y el proyecto al empezar el paso (para medir «se añadió una capa»). Helpers comunes en `school/checks.ts`.
- `setup` de la lección dibuja **archivos de práctica** sintéticos (foto de atardecer, retrato con fondo, logotipo base) con canvas: no hay descargas ni derechos de autor.
- `target` es un selector CSS: el maestro lo resalta con un pulso suave mientras el paso está activo.

## Progreso

`localStorage` (`estudio.school`): lecciones completadas, última lección, posición del maestro (izquierda/derecha). Se puede reiniciar desde el catálogo. No toca el formato `.estudio`.

## Buscador

Comandos `escuela.*`: abrir la escuela, continuar, y un comando por lección («Lección: Capas y selección»). Con sinónimos («tutorial», «aprender», «curso», «ayuda»).

## Plan de cursos

| Curso                | Estado      | Lecciones                                                    |
| -------------------- | ----------- | ------------------------------------------------------------ |
| Empieza aquí         | ✅ bloque 1 | espacios y proyecto, buscador y atajos, guardar y exportar   |
| Editar fotos (Foto)  | ✅ bloque 1 | capas, selección, texto, máscaras y estilos                  |
| Dibujar con vectores | ✅ bloque 1 | formas y color, pluma y nodos, alinear y agrupar, texto      |
| Revelado             | ✅ bloque 1 | luz, color, mirada de conjunto con curvas                    |
| Vectorizar           | ✅ bloque 2 | de imagen a trazado                                          |
| Video                | ✅ bloque 2 | cortar y unir, transiciones, color, exportar                 |
| Motion               | ✅ bloque 2 | keyframes, suavizado, exportar GIF/Lottie                    |
| UI / Web             | ✅ bloque 3 | marcos y auto layout, componentes, prototipo                 |
| Marca y Contenido    | ✅ bloque 3 | paleta y tipografía, kit de marca, publicaciones             |
| Diseño: teoría       | ✅ bloque 3 | composición, color, tipografía con ejercicios                |
| Foto avanzado        | ✅ bloque 4 | texto en el lienzo, filtros, retoque, ajustes, transformar   |
| Video: color         | ✅ bloque 4 | color con imágenes de práctica incluidas                     |
| Atajos por modo      | ✅ bloque 4 | lista de atajos y teclas que cambian con el modo             |
| Vector avanzado      | ✅ bloque 5 | Constructor de formas, símbolos                              |
| Revelado avanzado    | ✅ bloque 5 | RAW, catálogo (estrellas, marcas, palabras), ajustes locales |
| Animación avanzada   | ✅ bloque 5 | animaciones prediseñadas                                     |
| Varias páginas       | ✅ bloque 5 | crear y duplicar páginas                                     |
| Tablet y S Pen       | ✅ bloque 5 | pincel, deshacer con dos dedos, control de un dedo           |

## Límites conocidos

- La detección lee el proyecto, no los clics: pasos de «mira el panel» usan **Ya lo hice**.
- Las lecciones de teoría de color/composición son texto + ejercicio; sin diagramas animados todavía.
- Sin voz ni video; los textos están solo en español.

## Escritorio y tablet

Cada paso puede llevar `sayTouch`/`touch` (sin teclado, menús en ☰, paneles en cajones) y `via: "menu" | "left" | "right"` para que el maestro resalte ☰ o la pestaña del cajón. `target` admite alternativas separadas por `|`. `e2e/escuela-interfaz.spec.ts` comprueba en ambas interfaces que todo lo que señala el maestro existe: si un rediseño mueve un control, esa prueba falla.

Límites en tablet: el nombre del proyecto no se puede editar desde la barra y el Sello de clonar no tiene forma táctil de elegir origen (Alt+clic).

## Rutas

Plan completo en `docs/escuela-plan.md`. El catálogo se ordena por rutas (`TRACKS` en `courses/index.ts`) y tiene «¿Qué quieres lograr?».

- Cada lección nueva abre con una demostración por etapas y errores comunes (`demos*.ts`); el simulador de exposición está en `ExposureSim.tsx`.
- Hecho: fundamentos de color y tipografía, Dibujo 1 a 4 y 6, Fotografía 1, 2 y 4, Video (lenguaje, montaje, acabado y nivel profesional: organizar, subtítulos, mezcla y entregas) con preajustes de color que se exportan e importan, UX/UI con portafolio y Pensar como creativo.
- **Dibujo 5** (cabeza, rostro, manos, animales) usa láminas de dominio público con créditos (`school/assets/credits.ts`). La figura usa Muybridge e Ingres; el simulador de exposición usa una foto de dominio público de un caballo al galope, en dos capas.
- **Modo Dibujo** (curso «Dibujo: tu mesa de trabajo»): pinceles y capas, simetría, perspectiva, corrección de formas, referencia de relleno, video del proceso, acuarela y óleo, pinceles .abr y transformar lo seleccionado.
- Fotos de práctica de las lecciones de Fotografía: siguen siendo dibujadas; faltan fotos reales CC0.
