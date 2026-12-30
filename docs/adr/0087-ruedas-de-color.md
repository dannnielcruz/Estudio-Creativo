# ADR 0087: ruedas de color primarias (.estudio v52)

## Decisión

- `Adjustments.wheels` guarda cuatro ruedas opcionales (sombras, medios, luces y global): posición `x`, `y` en el círculo de color y luminosidad.
- Se calculan dentro de las tablas por canal que ya usan WebGL y la CPU, antes de las curvas. No hay sombreador aparte, así que Foto, Revelado y Video dan el mismo resultado en Mac, Windows y tablet.
- Las ruedas se copian y sincronizan con el grupo «Graduación de color».

## Consecuencias

- Los proyectos anteriores se abren igual; un proyecto v52 pide la versión nueva de la app.
- El color de una rueda no cambia la suma de los canales; la luz se ajusta con su deslizador.
