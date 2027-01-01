# ADR 0137: importar Lottie

## Contexto

La app exportaba Lottie pero no lo abría. Hace falta traer animaciones hechas fuera como capas editables.

## Decisión

- `packages/document/src/lottie-import.ts` traduce `.json` y `.lottie` a capas y fotogramas clave normales. No hay
  datos nuevos en el proyecto, así que no cambia `.estudio`.
- En un proyecto vacío toma el tamaño, ritmo y duración del archivo; en uno con capas, entra centrado bajo un nodo
  «Lottie: nombre». Es una sola operación de deshacer.
- El archivo no es de fiar: las expresiones no se ejecutan (se usa el valor guardado), no se descarga ninguna URL,
  solo se aceptan imágenes PNG, JPG, WebP o GIF incrustadas, y hay límites de tamaño, capas, elementos, fotogramas y
  profundidad de precomposiciones.
- Se compara con el reproductor oficial (`lottie-web`, solo para pruebas) en `e2e/lottie-import.spec.ts`.

## Qué se traduce

Formas (trazado, rectángulo, elipse, estrella), grupos, relleno, borde, degradado, recorte de trazo, sólidos,
imágenes, texto, nulos, principales, precomposiciones (aplanadas), mates de pista y una máscara por capa.

## Qué no, con aviso

Expresiones, efectos, estilos de capa, 3D, inclinación, reasignación de tiempo, repetidor, combinación de trazados,
esquinas redondeadas y otros modificadores, cambios de forma de un trazado (queda la primera), figuras que cambian de
tamaño por sí solas, degradados animados, animadores de texto y texto sobre trazado. Los degradados se ajustan a la
caja de cada figura y las precomposiciones no recortan a su tamaño.
