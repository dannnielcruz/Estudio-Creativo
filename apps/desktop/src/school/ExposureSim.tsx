import { useState } from "react";
import { APERTURES, ISOS, SHUTTERS, shot, shutterLabel } from "./exposure";

/** Escena de ejemplo que cambia con apertura, velocidad e ISO. */
export function ExposureSim() {
  const [a, setA] = useState(3);
  const [s, setS] = useState(3);
  const [i, setI] = useState(2);
  const aperture = APERTURES[a],
    shutter = SHUTTERS[s],
    iso = ISOS[i];
  const r = shot(aperture, shutter, iso);
  const light = Math.min(1.75, Math.max(0.18, 2 ** (r.ev * 0.4)));
  const copies = r.trail > 2 ? 8 : 1;
  return (
    <div className="school-sim" data-testid="exposure-sim">
      <svg viewBox="0 0 320 180" role="img" aria-label="Escena de ejemplo: persona, fondo y pelota en movimiento">
        <defs>
          <filter id="sim-blur" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation={r.bgBlur} />
          </filter>
          <filter id="sim-noise">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch" />
            <feColorMatrix type="saturate" values="0" />
          </filter>
        </defs>
        <g style={{ filter: `brightness(${light})` }}>
          <g filter="url(#sim-blur)">
            <rect x="-20" y="-20" width="360" height="130" fill="#5b86c9" />
            <rect x="-20" y="105" width="360" height="100" fill="#4d7a45" />
            {[20, 62, 250, 292].map((x) => (
              <g key={x}>
                <rect x={x - 4} y="80" width="8" height="30" fill="#5a4030" />
                <circle cx={x} cy="68" r="22" fill="#2f6b3a" />
              </g>
            ))}
            {[40, 110, 190, 230, 280].map((x, n) => (
              <circle key={x} cx={x} cy={20 + (n % 3) * 12} r="3" fill="#fff6c9" />
            ))}
          </g>
          <circle cx="155" cy="72" r="18" fill="#c98d68" />
          <path d="M122 180 C124 118 138 94 155 94 S186 118 188 180 Z" fill="#8c3f6b" />
          {Array.from({ length: copies }, (_, n) => (
            <circle
              key={n}
              cx={250 - (r.trail * n) / Math.max(1, copies - 1)}
              cy="140"
              r="14"
              fill="#f2a23a"
              opacity={copies === 1 ? 1 : 0.55 - n * 0.055}
            />
          ))}
        </g>
        <rect width="320" height="180" filter="url(#sim-noise)" opacity={r.noise} style={{ mixBlendMode: "overlay" }} />
      </svg>
      <p className="school-sim-meter" aria-live="polite">
        <b>
          Exposición {r.ev > 0 ? "+" : ""}
          {r.ev} EV.
        </b>{" "}
        {r.verdict}
      </p>
      {(
        [
          ["Apertura", `f/${aperture}`, a, setA, APERTURES.length, "sim-aperture", "Número bajo: entra más luz y el fondo se desenfoca."],
          [
            "Velocidad",
            shutterLabel(shutter),
            s,
            setS,
            SHUTTERS.length,
            "sim-shutter",
            "Lenta: entra más luz y lo que se mueve deja estela.",
          ],
          ["ISO", String(iso), i, setI, ISOS.length, "sim-iso", "Alto: más claridad, pero con grano."],
        ] as const
      ).map(([label, value, idx, set, n, id, note]) => (
        <label key={id} className="school-sim-row">
          <span>
            {label} <b>{value}</b>
          </span>
          <input type="range" min={0} max={n - 1} value={idx} data-testid={id} onChange={(e) => set(+e.target.value)} />
          <small>{note}</small>
        </label>
      ))}
    </div>
  );
}
