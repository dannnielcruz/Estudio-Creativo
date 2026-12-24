import type { Demo } from "./demos";
import { mk, sw, tx } from "./demoKit";

/** Demostraciones de video: encuadres y líneas de tiempo dibujadas (320×220). */

const person = (x: number, y: number, s: number) =>
  `<g transform="translate(${x} ${y}) scale(${s})"><circle cy="-38" r="14" fill="#eab491"/><path d="M-20 40v-44q0-22 20-22t20 22v44z" fill="#d9594c"/></g>`;
const shot = (s: number, y = 140, x = 160) =>
  `<svg width="320" height="220" viewBox="0 0 320 220" overflow="hidden"><rect x="30" y="20" width="260" height="160" fill="#8cc4ee"/><rect x="30" y="135" width="260" height="45" fill="#7ba05b"/><svg x="30" y="20" width="260" height="160" viewBox="30 20 260 160">${person(x, y, s)}</svg><rect x="30" y="20" width="260" height="160" fill="none" stroke="currentColor" stroke-width="4"/></svg>`;
const mini = (inner: string) => `<svg width="150" height="100" viewBox="0 0 320 220">${inner}</svg>`;
/** Pista con bloques [ancho, color, etiqueta]. */
const track = (y: number, blocks: [number, string, string][], h = 40) => {
  let x = 20;
  return blocks
    .map(([w, c, label]) => {
      const out = sw(x, y, c, w - 4, h) + (label ? tx(x + 8, y + h / 2 + 5, label, 13) : "");
      x += w;
      return out;
    })
    .join("");
};
const A = "#7c8db5",
  B = "#d99a6c",
  C = "#8fbf8a";
const st = (s: string, art: string) => ({ t: s, d: [], art });
const board = (n: number) =>
  Array.from({ length: 6 }, (_, i) => {
    const x = 20 + (i % 3) * 96,
      y = 30 + Math.floor(i / 3) * 90;
    const inner = i < n ? person(x + 42, y + 45, [0.45, 0.8, 1.6, 1.2, 0.7, 0.4][i]) : "";
    return (
      `<svg x="0" y="0" width="320" height="220" overflow="hidden"><clipPath id="sb${i}"><rect x="${x}" y="${y}" width="86" height="66"/></clipPath><g clip-path="url(#sb${i})">${inner}</g><rect x="${x}" y="${y}" width="86" height="66" fill="none" stroke="currentColor" stroke-width="2"/></svg>` +
      tx(x + 3, y + 80, String(i + 1), 12)
    );
  }).join("");

const RAW: Record<string, Demo> = {
  "vid-planos": {
    stages: [
      st("General: sitúa al espectador.", shot(0.5)),
      st("Medio: muestra quién y qué hace.", shot(1.3, 135)),
      st("Primer plano: muestra la emoción.", shot(3.4, 232)),
    ],
    mistakes: [mk("Todo el video en plano general", mini(shot(0.4)), "Alterna y acércate", mini(shot(2.6, 205)))],
  },
  "vid-ritmo": {
    stages: [
      st(
        "Tomas iguales: ritmo plano.",
        track(90, [
          [93, A, "4 s"],
          [93, B, "4 s"],
          [94, C, "4 s"],
        ]),
      ),
      st(
        "Cortas: energía.",
        track(90, [
          [40, A, ""],
          [40, B, ""],
          [40, C, ""],
          [40, A, ""],
          [40, B, ""],
          [80, C, ""],
        ]),
      ),
      st(
        "Larga, corta, corta: respira y acelera.",
        track(90, [
          [150, A, "respira"],
          [50, B, ""],
          [50, C, ""],
          [30, A, ""],
        ]),
      ),
    ],
    mistakes: [
      mk(
        "Plano que se queda de más",
        mini(
          track(
            80,
            [
              [240, A, "…"],
              [40, B, ""],
            ],
            60,
          ),
        ),
        "Corta al entenderse",
        mini(
          track(
            80,
            [
              [90, A, ""],
              [90, B, ""],
              [100, C, ""],
            ],
            60,
          ),
        ),
      ),
    ],
  },
  "vid-guion": {
    stages: [
      st("Primer plano de la lista: dónde estamos.", board(1)),
      st("Personaje y lo que quiere.", board(3)),
      st("Seis planos cuentan la historia completa.", board(6)),
    ],
    mistakes: [
      mk(
        "Grabar sin plan",
        track(
          80,
          [
            [60, A, "?"],
            [60, A, "?"],
            [60, A, "?"],
          ],
          60,
        ),
        "Cada plano con un motivo",
        track(
          80,
          [
            [60, A, "1"],
            [60, B, "2"],
            [60, C, "3"],
          ],
          60,
        ),
      ),
    ],
  },
  "vid-transiciones": {
    stages: [
      st(
        "Corte: una toma sigue a la otra.",
        track(90, [
          [140, A, "A"],
          [140, B, "B"],
        ]),
      ),
      st(
        "Fundido cruzado: se mezclan; sugiere paso del tiempo.",
        track(90, [
          [140, A, "A"],
          [140, B, "B"],
        ]) + `<path d="M135 90l50 40M135 130l50-40" stroke="currentColor" stroke-width="3"/>`,
      ),
      st(
        "Fundido a negro: cierra.",
        track(90, [
          [140, A, "A"],
          [60, "#222", ""],
          [80, B, "B"],
        ]),
      ),
    ],
    mistakes: [
      mk(
        "Una transición distinta en cada corte",
        track(
          80,
          [
            [50, A, "★"],
            [50, B, "◎"],
            [50, C, "◆"],
          ],
          60,
        ),
        "Cortes limpios y una sola al final",
        track(
          80,
          [
            [70, A, ""],
            [70, B, ""],
            [70, C, ""],
          ],
          60,
        ),
      ),
    ],
  },
  "vid-sonido": {
    stages: [
      st(
        "Imagen arriba, sonido abajo, cortados juntos.",
        track(60, [
          [140, A, "imagen A"],
          [140, B, "imagen B"],
        ]) +
          track(110, [
            [140, A, "audio A"],
            [140, B, "audio B"],
          ]),
      ),
      st(
        "Corte J: el audio de B entra antes.",
        track(60, [
          [160, A, "imagen A"],
          [120, B, "imagen B"],
        ]) +
          track(110, [
            [110, A, "audio A"],
            [170, B, "audio B"],
          ]),
      ),
      st(
        "Corte L: el audio de A continúa sobre B.",
        track(60, [
          [110, A, "imagen A"],
          [170, B, "imagen B"],
        ]) +
          track(110, [
            [170, A, "audio A"],
            [110, B, "audio B"],
          ]),
      ),
    ],
    mistakes: [
      mk(
        "Música tan alta como la voz",
        track(30, [[130, A, "voz"]], 40) + track(80, [[130, B, "música"]], 40),
        "Música baja bajo la voz",
        track(30, [[130, A, "voz"]], 40) + track(92, [[130, B, ""]], 14),
      ),
    ],
  },
  "vid-preajustes": {
    stages: [
      st("Dos tomas con distinta luz.", sw(20, 50, "#4a5a78", 134, 110) + sw(166, 50, "#d9a066", 134, 110)),
      st("Corrige: que ambas se vean neutras.", sw(20, 50, "#8a93a3", 134, 110) + sw(166, 50, "#9a948c", 134, 110)),
      st("Aplica el mismo preajuste: un solo estilo.", sw(20, 50, "#b9855f", 134, 110) + sw(166, 50, "#b98a63", 134, 110)),
    ],
    mistakes: [
      mk(
        "Estilo encima de tomas sin corregir",
        sw(5, 20, "#3a4a9a", 68, 60) + sw(77, 20, "#f08a20", 68, 60),
        "Corregir y luego estilizar",
        sw(5, 20, "#b9855f", 68, 60) + sw(77, 20, "#b98a63", 68, 60),
      ),
    ],
  },
  "vid-voz": {
    stages: [
      st("Escribe el guion, una frase por fila.", sw(30, 40, A, 260, 30) + sw(30, 85, A, 220, 30) + sw(30, 130, A, 240, 30)),
      st("Cada frase es un clip en la pista de voz.", sw(20, 80, B, 80, 45) + sw(120, 80, B, 90, 45) + sw(230, 80, B, 70, 45)),
      st("La música baja mientras habla la voz.", sw(20, 40, B, 120, 40) + sw(180, 40, B, 100, 40) + `<path d="M20 120h0l10 25h100l15 -25h30l15 25h90l10 -25h10" fill="none" stroke="currentColor" stroke-width="4"/>`),
    ],
    mistakes: [
      mk(
        "Música al mismo volumen que la voz",
        sw(5, 25, B, 140, 30) + sw(5, 65, "#d9a066", 140, 30),
        "Música por debajo de la voz",
        sw(5, 25, B, 140, 30) + sw(5, 80, "#d9a066", 140, 10),
      ),
    ],
  },
  "vid-entrega": {
    stages: [
      st("Horizontal 16:9.", sw(32, 38, A, 256, 144) + tx(135, 118, "16:9", 20)),
      st("Vertical 9:16 para reels.", sw(115, 10, B, 90, 160) + tx(140, 98, "9:16", 18)),
      st(
        "Deja zona segura y pon subtítulos.",
        sw(115, 10, B, 90, 160) +
          `<rect x="125" y="35" width="70" height="105" fill="none" stroke="currentColor" stroke-dasharray="6 5"/>` +
          sw(130, 115, "#222", 60, 16),
      ),
    ],
    mistakes: [
      mk(
        "Texto pegado abajo: lo tapa la interfaz",
        sw(48, 0, B, 54, 96) + sw(52, 84, "#222", 46, 10),
        "Texto dentro de la zona segura",
        sw(48, 0, B, 54, 96) + sw(52, 58, "#222", 46, 10),
      ),
    ],
  },
};

export const DEMOS_VIDEO: Record<string, Demo> = Object.fromEntries(Object.entries(RAW).map(([k, d]) => [k, { ...d, swap: true }]));
