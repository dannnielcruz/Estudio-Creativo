import { useState } from "react";
import { Scene } from "./ExposureScene";
import { creditLine } from "./assets/credits";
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
  return (
    <div className="school-sim" data-testid="exposure-sim">
      <div className="school-sim-view">
        <svg viewBox="0 0 320 220" role="img" aria-label="Montaje de ejemplo: un ciclista pasa frente a una calle de noche">
          <filter id="sim-noise">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch" />
            <feColorMatrix type="saturate" values="0" />
          </filter>
          <Scene blur={r.bgBlur} light={light} trail={r.trail} />
          <rect width="320" height="220" filter="url(#sim-noise)" opacity={r.noise} style={{ mixBlendMode: "overlay" }} />
        </svg>
        <p className="school-sim-meter" aria-live="polite">
          <b>
            Exposición {r.ev > 0 ? "+" : ""}
            {r.ev} EV.
          </b>{" "}
          {r.verdict}
        </p>
        <p className="school-credit">
          Montaje. Fondo: {creditLine("sim-fondo.jpg")}. Ciclista: {creditLine("sim-ciclista.webp")}.
        </p>
      </div>
      <div className="school-sim-controls">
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
    </div>
  );
}
