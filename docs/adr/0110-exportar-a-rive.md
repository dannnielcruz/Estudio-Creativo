# ADR 0110: Exportar a Rive (.riv)

## Decisión

- El archivo se escribe directamente en el formato binario `.riv` v7, con las definiciones de `rive-runtime` (el
  reproductor oficial, de código abierto). No usa servicios ni programas externos.
- La prueba es el reproductor oficial (`@rive-app/canvas-advanced-single`): `e2e/rive*.spec.ts` abre lo exportado,
  compara fotogramas con la app y acciona clic, cursor, presión y tiempos.
- **Motion:** capas como nodos anidados, con la misma geometría que la vista previa. Con estados, una animación por
  tramo y una máquina «Estados»; sin ellos, una animación en bucle.
- **UI/Web:** desde la pantalla seleccionada (o la de inicio), las pantallas alcanzables, sus transiciones y «Atrás», y
  una capa de estados por cada instancia con variantes.
- El texto sale como contornos. Lo que Rive no representa sale como imagen si así se ve igual; si no, se avisa. Los
  avisos quedan en pantalla hasta cerrarlos.

## Límites (se avisan al exportar)

- Sin Smart Animate (sale como fundido) ni transición entre variantes (el cambio es instantáneo).
- «Atrás» vuelve a una sola pantalla de origen. Todas las pantallas usan el tamaño de la primera.
- Sin mates de luminosidad o invertidos, ni recorte con capas que no sean formas o trazados.
- Fotogramas por segundo enteros. El cambio de orden por profundidad en 2.5D no se reproduce.
- Los grosores de texto distintos de 400 y 700 salen como normal o negrita.
- El archivo es para reproducir. No se abre como proyecto en el editor de Rive (`.rev`).
