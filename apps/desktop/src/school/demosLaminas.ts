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
import figuraImg from "./assets/figura.jpg";
import ingres from "./assets/ingres.jpg";
import trenzas from "./assets/trenzas.jpg";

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
    p.art + lines.map((d) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="1.2" stroke-linecap="round"/>`).join("");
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
  {
    other: {
      art: plate(trenzas, 587, 800).art,
      credit: creditLine("trenzas.jpg"),
      note: "otra persona, en tres cuartos y mirando por encima del hombro.",
    },
  },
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
/** Dedos de la mano de abajo: punta, dos articulaciones y nudillo. */
const INDEX: Pt[] = [
  [340, 398],
  [378, 462],
  [408, 508],
  [545, 548],
];
const MIDDLE: Pt[] = [
  [258, 420],
  [293, 478],
  [327, 538],
  [500, 598],
];
const RING: Pt[] = [
  [238, 485],
  [264, 545],
  [308, 598],
  [455, 642],
];
const LITTLE: Pt[] = [
  [234, 577],
  [260, 634],
  [318, 670],
  [410, 686],
];
const FINGERS = [INDEX, MIDDLE, RING, LITTLE];
const dots = (...points: Pt[]) => points.map(([x, y]) => M.oval(x, y, 9, 9));
const fingerLines = FINGERS.map((f) => M.line(...f));
const handDemo = demo(
  "manos.jpg",
  [
    { t: "Observa el estudio: dos manos, una que señala y otra que sostiene.", d: [], art: M.art },
    {
      t: "El bloque de cada palma: llega hasta los nudillos y termina antes de la muñeca.",
      d: [
        M.line([330, 112], [398, 88], [445, 142], [418, 215], [382, 288], [327, 240], [330, 112]),
        M.line([545, 548], [602, 515], [628, 600], [590, 690], [410, 686], [455, 642], [500, 598], [545, 548]),
      ],
    },
    {
      t: "El pulgar sale de un costado, con solo dos tramos visibles.",
      d: [M.line([365, 120], [478, 130], [562, 152]), M.line([640, 548], [598, 488], [560, 422], [533, 358])],
    },
    {
      t: "Los dedos: tramos que se acortan, doblados en cada articulación.",
      d: [M.line([392, 222], [428, 298], [470, 348], [505, 392]), ...fingerLines],
    },
    {
      t: "Marca las articulaciones de cada dedo: los nudillos forman un arco.",
      d: [M.curve([545, 548], [498, 600], [458, 642], [410, 686]), ...dots(...FINGERS.flatMap((f) => f.slice(1)))],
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
      (p) => FINGERS.map((f) => p.line(...f)),
    ),
  ],
  M.art,
);

// ---------- Animales ----------
const G = plate(gatos, 1000, 676);
const catDemo = demo(
  "gatos-boceto.jpg",
  [
    { t: "Un boceto rápido de dos gatos. Trabajamos solo con el de delante.", d: [], art: G.art },
    { t: "La cabeza: un óvalo.", d: [G.oval(210, 142, 70, 68)] },
    { t: "Pecho y cadera: dos masas inclinadas, como la postura.", d: [G.oval(262, 268, 100, 92), G.oval(455, 372, 122, 88)] },
    {
      t: "La silueta: sigue el contorno real del lomo, la barriga y la pata levantada.",
      d: [
        G.curve(
          [165, 214],
          [156, 250],
          [170, 290],
          [184, 305],
          [178, 330],
          [205, 374],
          [255, 408],
          [320, 432],
          [400, 455],
          [455, 467],
          [505, 452],
          [545, 418],
          [578, 385],
          [590, 345],
        ),
        G.curve(
          [166, 214],
          [215, 182],
          [270, 162],
          [310, 170],
          [335, 195],
          [375, 225],
          [430, 252],
          [480, 282],
          [522, 308],
          [545, 292],
          [542, 262],
          [560, 248],
          [578, 252],
        ),
      ],
    },
    {
      t: "Al final, orejas, ojos cerrados y cola.",
      d: [
        G.line([138, 190], [136, 106], [163, 108], [205, 76], [228, 46], [236, 80], [272, 106], [283, 160]),
        G.curve([210, 126], [222, 122], [234, 130]),
        G.curve([253, 126], [261, 134], [268, 128]),
        G.curve([590, 345], [540, 358], [512, 398], [478, 428], [440, 418], [436, 398]),
      ],
    },
  ],
  [
    pair(
      gatos,
      1000,
      676,
      "Empezar por los ojos y el pelo",
      (p) => [p.oval(222, 128, 14, 8), p.oval(261, 130, 12, 8), p.line([330, 390], [355, 420]), p.line([380, 385], [405, 420])],
      "Empezar por las masas",
      (p) => [p.oval(210, 142, 70, 68), p.oval(262, 268, 100, 92), p.oval(455, 372, 122, 88)],
    ),
  ],
  G.art,
  { other: { art: plate(estampa, 1000, 647).art, credit: creditLine("gatos-estampa.jpg"), note: "fíjate en el pelaje y el volumen." } },
);

// ---------- Figura ----------
// Dos fotogramas de la misma secuencia de Muybridge: de perfil y de frente.
const F = plate(figuraImg, 800, 750);
const figureDemo = demo(
  "figura.jpg",
  [
    { t: "Una persona que camina, de perfil y de frente. Mira primero hacia dónde carga el peso.", d: [], art: F.art },
    {
      t: "Línea de acción: un solo gesto de la cabeza al pie que sostiene.",
      d: [
        F.curve([236, 66], [190, 165], [185, 290], [222, 400], [266, 540], [270, 705]),
        F.curve([588, 62], [595, 215], [575, 350], [560, 500], [562, 690]),
      ],
    },
    {
      t: "Tres masas: cabeza, caja del pecho y pelvis. Fíjate en cómo se inclina cada una.",
      d: [
        F.oval(243, 100, 36, 44),
        F.oval(197, 208, 46, 76),
        F.oval(200, 355, 52, 50),
        F.oval(588, 102, 40, 52),
        F.oval(590, 222, 70, 76),
        F.oval(588, 340, 72, 50),
      ],
    },
    {
      t: "Ejes de hombros y caderas, y una plomada desde el cuello: dicen dónde está el peso.",
      d: [F.line([512, 172], [662, 163]), F.line([522, 338], [656, 322]), F.line([586, 150], [570, 692]), F.line([196, 145], [196, 712])],
    },
    {
      t: "Brazos y piernas como tramos, con un punto en cada articulación.",
      d: [
        F.line([185, 170], [190, 295], [218, 420]),
        F.line([215, 200], [252, 335], [318, 398]),
        F.line([218, 352], [272, 515], [278, 672], [352, 718]),
        F.line([188, 362], [195, 535], [85, 658], [108, 712]),
        F.line([520, 180], [506, 305], [510, 425]),
        F.line([656, 172], [672, 290], [676, 372]),
        F.line([552, 355], [563, 510], [574, 645], [562, 690]),
        F.line([625, 350], [618, 505], [622, 615], [636, 652]),
        ...(
          [
            // Perfil: brazo cercano y lejano (hombro, codo, muñeca).
            [185, 170],
            [190, 295],
            [218, 420],
            [215, 200],
            [252, 335],
            [318, 398],
            // Perfil: pierna delantera y trasera (cadera, rodilla, tobillo).
            [218, 352],
            [272, 515],
            [278, 672],
            [188, 362],
            [195, 535],
            [85, 658],
            // Frente: brazos.
            [520, 180],
            [506, 305],
            [510, 425],
            [656, 172],
            [672, 290],
            [676, 372],
            // Frente: piernas.
            [552, 355],
            [563, 510],
            [574, 645],
            [625, 350],
            [618, 505],
            [622, 615],
          ] as Pt[]
        ).map(([x, y]) => F.oval(x, y, 7, 7)),
      ],
    },
  ],
  [
    pair(
      figuraImg,
      800,
      750,
      "Palitos rectos e iguales",
      (p) => [p.line([590, 100], [590, 400], [560, 690]), p.line([590, 400], [620, 690]), p.line([510, 220], [670, 220])],
      "Gesto, masas y peso",
      (p) => [p.curve([588, 62], [595, 215], [575, 350], [560, 500], [562, 690]), p.oval(590, 222, 70, 76), p.oval(588, 340, 72, 50)],
    ),
  ],
  F.art,
  {
    other: {
      art: plate(ingres, 737, 900).art,
      credit: creditLine("ingres.jpg"),
      note: "otro cuerpo, sentado: el volumen sale de la luz y la sombra.",
    },
  },
);

export const DEMOS_LAMINAS: Record<string, Demo> = {
  "dib-cabeza": headDemo,
  "dib-rostro": faceDemo,
  "dib-figura": figureDemo,
  "dib-manos": handDemo,
  "dib-animales": catDemo,
};
