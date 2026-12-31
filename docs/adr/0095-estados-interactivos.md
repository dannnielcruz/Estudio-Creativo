# ADR 0095: estados interactivos en UI / Web y Motion

## Contexto

Faltaban las máquinas de estados (paridad con los componentes interactivos de Figma y con Rive).

## Decisión

UI / Web: una interacción puede «cambiar a estado» (variante) con clic, cursor, presión o espera. Las definidas en el componente principal de cada variante las heredan sus instancias; las de la instancia mandan. El reproductor calcula la variante sin tocar el documento. Motion: cada composición puede tener estados (tramo, repetir) con un destino para clic, cursor y fin; se prueban en la app y van como `markers` en Lottie. .estudio v56.

## Consecuencias

Un lector anterior descarta los estados de Motion y no entiende la acción nueva de UI. No se exportan al HTML, ni a video, ni como máquina de estados de Rive o dotLottie. Las instancias anidadas dentro de otro componente no reaccionan.
