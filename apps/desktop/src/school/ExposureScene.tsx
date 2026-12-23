/** Foto del simulador en dos capas: la orilla (fondo) y un caballo al galope. */
import fondo from "./assets/sim-fondo.jpg";
import caballo from "./assets/sim-caballo.webp";

/** Sitio del recorte en el recuadro de 320×220 (foto de 960×660). */
const BOX = { x: 328 / 3, y: 152 / 3, width: 567 / 3, height: 347 / 3 };

export function Scene({ blur, light, trail }: { blur: number; light: number; trail: number }) {
  // Barrido horizontal continuo: cuanto más lenta la velocidad, más largo.
  const sweep = Math.min(80, trail * 0.7);
  return (
    <>
      <filter id="sim-blur" x="0" y="0" width="100%" height="100%">
        <feGaussianBlur stdDeviation={blur} />
        {/* Sin esto los bordes de la foto se desvanecen al desenfocar. */}
        <feComponentTransfer>
          <feFuncA type="table" tableValues="1 1" />
        </feComponentTransfer>
      </filter>
      <filter id="sim-motion" x="-60%" y="-5%" width="220%" height="110%">
        <feGaussianBlur stdDeviation={`${sweep / 3.2} 0`} />
      </filter>
      <g style={{ filter: `brightness(${light})` }}>
        <image href={fondo} width="320" height="220" filter={blur > 0.05 ? "url(#sim-blur)" : undefined} />
        {/* Galopa hacia la izquierda: la estela queda detrás, a la derecha. */}
        <image href={caballo} {...BOX} x={BOX.x + sweep / 4} filter={sweep > 0.5 ? "url(#sim-motion)" : undefined} />
      </g>
    </>
  );
}
