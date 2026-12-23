import type { Demo, Mistake, Stage } from "./demos";
import { creditLine } from "./assets/credits";
import cabeza from "./assets/cabeza.jpg";
import mano from "./assets/manos.jpg";
import gatos from "./assets/gatos-boceto.jpg";
import estampa from "./assets/gatos-estampa.jpg";
import tristeza from "./assets/tristeza.jpg";
import risa from "./assets/risa.jpg";
import colera from "./assets/colera.jpg";
import espanto from "./assets/espanto.jpg";
import calma from "./assets/contemplacion.jpg";

/**
 * Demostraciones sobre láminas reales: la construcción se dibuja encima de la obra.
 * Las coordenadas van en píxeles de cada imagen y se convierten al recuadro de 320×220.
 */
type Pt = [number, number];
const INK = "#6d28d9";

function plate(href: string, w: number, h: number, box = { w: 320, h: 220 }) {
  const s = Math.min(box.w / w, box.h / h);
  const x0 = (box.w - w * s) / 2,
    y0 = (box.h - h * s) / 2;
  const at = ([x, y]: Pt) => `${(x0 + x * s).toFixed(1)} ${(y0 + y * s).toFixed(1)}`;
  return {
    art: `<image href="${href}" x="${x0.toFixed(1)}" y="${y0.toFixed(1)}" width="${(w * s).toFixed(1)}" height="${(h * s).toFixed(1)}"/>`,
    oval: (cx: number, cy: number, rx: number, ry: number) =>
      `M${at([cx - rx, cy])}a${(rx * s).toFixed(1)} ${(ry * s).toFixed(1)} 0 1 0 ${(2 * rx * s).toFixed(1)} 0a${(rx * s).toFixed(1)} ${(ry * s).toFixed(1)} 0 1 0 ${(-2 * rx * s).toFixed(1)} 0`,
    line: (...p: Pt[]) => "M" + p.map(at).join("L"),
    /** Curva suave que pasa cerca de los puntos. */
    curve: (...p: Pt[]) => {
      let d = `M${at(p[0])}`;
      for (let i = 1; i < p.length - 1; i++) {
        const mid: Pt = [(p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2];
        d += `Q${at(p[i])} ${at(i === p.length - 2 ? p[p.length - 1] : mid)}`;
      }
      return d;
    },
  };
}
type Plate = ReturnType<typeof plate>;

/** Par de errores: la misma lámina en pequeño con la guía mal y bien puesta. */
function pair(
  href: string,
  w: number,
  h: number,
  badText: string,
  bad: (p: Plate) => string[],
  goodText: string,
  good: (p: Plate) => string[],
) {
  const p = plate(href, w, h, { w: 150, h: 100 });
  const art = (lines: string[], color: string) =>
    p.art + lines.map((d) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round"/>`).join("");
  return { badText, bad: "", badArt: art(bad(p), "#d92d20"), goodText, good: "", goodArt: art(good(p), INK) } satisfies Mistake;
}

const demo = (file: string, stages: Stage[], mistakes: Mistake[], art: string, extra: Partial<Demo> = {}): Demo => ({
  stages,
  mistakes,
  art,
  ink: INK,
  credit: creditLine(file),
  ...extra,
});

// ---------- Cabeza ----------
const H = plate(cabeza, 560, 680);
const headDemo = demo(
  "cabeza.jpg",
  [
    { t: "Observa la lámina: ¿hacia dónde mira?, ¿qué tan ancha es la cabeza frente a su alto?", d: [], art: H.art },
    { t: "El cráneo: un óvalo que incluye lo que tapa el sombrero.", d: [H.oval(305, 205, 150, 172)] },
    {
      t: "Línea central y tres guías: ojos, base de la nariz y boca.",
      d: [
        H.curve([315, 35], [262, 170], [270, 300], [285, 445]),
        H.line([160, 222], [432, 214]),
        H.line([175, 306], [412, 300]),
        H.line([205, 348], [385, 345]),
      ],
    },
    {
      t: "La mandíbula cuelga del cráneo y baja hasta el mentón (aquí, bajo la barba).",
      d: [H.curve([162, 230], [170, 345], [215, 420], [285, 452], [360, 420], [420, 325], [436, 225])],
    },
    {
      t: "Ahora los rasgos sobre sus guías: párpados, nariz, labios, oreja y cuello.",
      d: [
        H.curve([198, 222], [224, 207], [252, 222]),
        H.curve([312, 218], [340, 203], [368, 214]),
        H.curve([268, 220], [250, 295], [282, 312], [312, 296]),
        H.curve([238, 346], [282, 336], [326, 344]),
        H.oval(446, 252, 17, 46),
        H.curve([215, 430], [205, 480], [195, 525]),
        H.curve([392, 420], [405, 455], [420, 495]),
      ],
    },
  ],
  [
    pair(
      cabeza,
      560,
      680,
      "Ojos demasiado arriba",
      (p) => [p.line([160, 130], [432, 122])],
      "Ojos a media altura de la cabeza",
      (p) => [p.line([160, 222], [432, 214]), p.line([150, 33], [450, 33]), p.line([150, 445], [450, 445])],
    ),
    pair(
      cabeza,
      560,
      680,
      "Línea central recta y sin giro",
      (p) => [p.line([305, 30], [305, 450])],
      "La línea central sigue el volumen",
      (p) => [p.curve([315, 35], [262, 170], [270, 300], [285, 445])],
    ),
  ],
  H.art,
);

// ---------- Rostros ----------
const face = (href: string, w: number, h: number, t: string, lines: (p: Plate) => string[]): Stage => {
  const p = plate(href, w, h);
  return { t, art: p.art, d: lines(p) };
};
const faceDemo = demo(
  "tristeza.jpg",
  [
    face(calma, 300, 350, "Contemplación: cejas suaves, ojos abiertos hacia arriba y labios apenas separados.", (p) => [
      p.curve([140, 72], [172, 58], [205, 68]),
      p.oval(185, 92, 22, 13),
      p.curve([165, 185], [188, 180], [208, 192]),
    ]),
    face(tristeza, 340, 340, "Tristeza: el extremo interior de las cejas sube, el párpado cae y las comisuras bajan.", (p) => [
      p.line([48, 108], [96, 84]),
      p.line([108, 78], [160, 96]),
      p.curve([112, 205], [138, 186], [172, 200]),
    ]),
    face(risa, 320, 340, "Risa: las mejillas empujan, los ojos se entrecierran y la boca se abre hacia arriba.", (p) => [
      p.curve([55, 128], [78, 118], [100, 134]),
      p.curve([145, 135], [172, 122], [200, 136]),
      p.curve([78, 195], [112, 232], [160, 196]),
    ]),
    face(colera, 290, 320, "Cólera: las cejas bajan hacia el centro, los ojos se fijan y la boca se aprieta.", (p) => [
      p.line([58, 140], [112, 172]),
      p.line([124, 166], [184, 118]),
      p.curve([108, 250], [135, 230], [165, 238]),
    ]),
    face(espanto, 310, 320, "Espanto: cejas altas y juntas, ojos muy abiertos y boca abierta.", (p) => [
      p.curve([165, 140], [200, 118], [235, 128]),
      p.oval(215, 158, 22, 14),
      p.oval(237, 232, 20, 24),
    ]),
  ],
  [
    pair(
      tristeza,
      340,
      340,
      "Solo la boca cambia",
      (p) => [p.curve([112, 205], [138, 186], [172, 200])],
      "Cejas, párpados y boca a la vez",
      (p) => [p.line([48, 108], [96, 84]), p.line([108, 78], [160, 96]), p.curve([112, 205], [138, 186], [172, 200])],
    ),
  ],
  plate(risa, 320, 340).art,
  { swap: true },
);

// ---------- Manos ----------
const M = plate(mano, 750, 862);
const handDemo = demo(
  "manos.jpg",
  [
    { t: "Observa el estudio: dos manos, una que señala y otra que sostiene.", d: [], art: M.art },
    {
      t: "El bloque de cada palma, como una caja.",
      d: [
        M.line([320, 95], [440, 85], [470, 215], [405, 310], [320, 270], [320, 95]),
        M.line([455, 525], [640, 480], [690, 610], [625, 695], [440, 700], [455, 525]),
      ],
    },
    {
      t: "El pulgar sale de un costado, en cuña.",
      d: [M.line([390, 105], [455, 150], [515, 165], [582, 165]), M.line([645, 540], [590, 468], [548, 425], [530, 355])],
    },
    {
      t: "Los dedos: tramos que se acortan, doblados en cada articulación.",
      d: [
        M.line([395, 195], [425, 270], [462, 330], [508, 402]),
        M.line([500, 560], [405, 522], [368, 462], [340, 395]),
        M.line([445, 600], [345, 560], [292, 498], [250, 420]),
        M.line([430, 645], [335, 612], [272, 558], [240, 482]),
        M.line([415, 692], [320, 680], [262, 630], [234, 572]),
      ],
    },
    {
      t: "Marca los nudillos: forman un arco, no una línea recta.",
      d: [
        M.curve([505, 558], [445, 602], [430, 648], [416, 692]),
        ...[
          [500, 560],
          [445, 600],
          [430, 645],
          [415, 692],
          [368, 462],
          [292, 498],
          [272, 558],
        ].map(([x, y]) => M.oval(x, y, 13, 13)),
      ],
    },
  ],
  [
    pair(
      mano,
      750,
      862,
      "Dedos como barras paralelas e iguales",
      (p) => [0, 1, 2, 3].map((i) => p.line([500, 520 + i * 55], [250, 520 + i * 55])),
      "Cada dedo tiene su largo y su quiebre",
      (p) => [
        p.line([500, 560], [405, 522], [368, 462], [340, 395]),
        p.line([445, 600], [345, 560], [292, 498], [250, 420]),
        p.line([430, 645], [335, 612], [272, 558], [240, 482]),
        p.line([415, 692], [320, 680], [262, 630], [234, 572]),
      ],
    ),
  ],
  M.art,
);

// ---------- Animales ----------
const G = plate(gatos, 1000, 676);
const catDemo = demo(
  "gatos-boceto.jpg",
  [
    { t: "Un boceto rápido: antes del pelo, el artista resolvió las masas.", d: [], art: G.art },
    { t: "Las cabezas: dos óvalos.", d: [G.oval(212, 135, 72, 66), G.oval(495, 170, 85, 80)] },
    {
      t: "Pecho y cadera: óvalos grandes, inclinados según la postura.",
      d: [G.oval(290, 265, 125, 82), G.oval(440, 365, 135, 92), G.oval(670, 300, 140, 105)],
    },
    {
      t: "Une las masas con el lomo y la barriga y añade patas y cola.",
      d: [
        G.curve([165, 220], [170, 370], [320, 455], [470, 465], [590, 370]),
        G.curve([590, 195], [760, 215], [815, 330]),
        G.curve([630, 290], [610, 420], [690, 450]),
      ],
    },
  ],
  [
    pair(
      gatos,
      1000,
      676,
      "Empezar por el pelo y los ojos",
      (p) => [p.oval(470, 182, 14, 8), p.oval(520, 185, 14, 8), p.line([440, 250], [460, 290]), p.line([480, 250], [500, 290])],
      "Empezar por las masas",
      (p) => [p.oval(495, 170, 85, 80), p.oval(670, 300, 140, 105), p.oval(290, 265, 125, 82), p.oval(440, 365, 135, 92)],
    ),
  ],
  plate(estampa, 1000, 647).art,
);

export const DEMOS_LAMINAS: Record<string, Demo> = {
  "dib-cabeza": headDemo,
  "dib-rostro": faceDemo,
  "dib-manos": handDemo,
  "dib-animales": catDemo,
};
