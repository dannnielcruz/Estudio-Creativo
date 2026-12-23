/** Foto del simulador en dos capas: la plaza (fondo) y el ciclista que camina (persona en movimiento). */
import fondo from "./assets/sim-fondo.jpg";
import persona from "./assets/sim-persona.webp";

/** Sitio del recorte dentro de la foto de 960×660, llevado al recuadro de 320×220. */
const BOX = { x: 367 / 3, y: 18 / 3, width: 356 / 3, height: 633 / 3 };

export function Scene({ blur, light, trail, copies }: { blur: number; light: number; trail: number; copies: number }) {
  // Quien camina avanza hacia la izquierda: la estela queda detrás, a la derecha.
  const move = Math.min(64, trail * 0.55);
  return (
    <>
      <filter id="sim-blur" x="0" y="0" width="100%" height="100%">
        <feGaussianBlur stdDeviation={blur} />
        {/* Sin esto los bordes de la foto se desvanecen al desenfocar. */}
        <feComponentTransfer>
          <feFuncA type="table" tableValues="1 1" />
        </feComponentTransfer>
      </filter>
      <g style={{ filter: `brightness(${light})` }}>
        <image href={fondo} width="320" height="220" filter={blur > 0.05 ? "url(#sim-blur)" : undefined} />
        {Array.from({ length: copies }, (_, n) => (
          <image
            key={n}
            href={persona}
            {...BOX}
            x={BOX.x + (move * n) / Math.max(1, copies - 1)}
            opacity={copies === 1 ? 1 : n === 0 ? 0.75 : 0.34 - n * 0.025}
          />
        ))}
      </g>
    </>
  );
}
