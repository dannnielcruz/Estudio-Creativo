/** Demostraciones de Dibujo 4 a 6 (lienzo 320×220; errores en 150×100). */
import type { Demo, Mistake } from "./demos";

const E = (cx: number, cy: number, rx: number, ry: number) =>
  `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 ${-rx * 2} 0`;
const R = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h${-w}z`;
const D = (x: number, y: number) => E(x, y, 2.5, 2.5);
/** Miembro o dedo: cápsula redondeada entre dos puntos, con ancho inicial y final. */
const C = (x1: number, y1: number, x2: number, y2: number, r1: number, r2 = r1 * 0.8) => {
  const a = Math.atan2(y2 - y1, x2 - x1) + Math.PI / 2,
    f = (v: number) => v.toFixed(1),
    p = (x: number, y: number, r: number, k: number) => `${f(x + k * r * Math.cos(a))} ${f(y + k * r * Math.sin(a))}`;
  return `M${p(x1, y1, r1, 1)}L${p(x2, y2, r2, 1)}A${f(r2)} ${f(r2)} 0 0 0 ${p(x2, y2, r2, -1)}L${p(x1, y1, r1, -1)}A${f(r1)} ${f(r1)} 0 0 0 ${p(x1, y1, r1, 1)}`;
};
const m = (badText: string, bad: string, goodText: string, good: string): Mistake => ({ badText, bad, goodText, good });

/* Figura humana: cabeza, tórax, pelvis y miembros como cápsulas, escalada. */
const person = (x: number, h: number, wide: number) => {
  const u = h / 7.5,
    top = 205 - h,
    w = u * wide,
    k = u * 0.24 * Math.max(1, wide * 1.3);
  const side = (s: number) => [
    C(x + s * w, top + u * 1.6, x + s * (w + u * 0.35), top + u * 3, k, k * 0.75),
    C(x + s * (w + u * 0.35), top + u * 3, x + s * (w + u * 0.45), top + u * 4.3, k * 0.75, k * 0.5),
    C(x + s * w * 0.45, top + u * 4, x + s * w * 0.65, top + u * 5.7, k * 1.25, k * 0.85),
    C(x + s * w * 0.65, top + u * 5.7, x + s * w * 0.65, top + u * 7.4, k * 0.85, k * 0.55),
  ];
  return [
    E(x, top + u * 0.5, u * 0.38, u * 0.5),
    E(x, top + u * 2, w, u * 0.85),
    E(x, top + u * 3.6, w * 0.82, u * 0.55),
    ...side(-1),
    ...side(1),
  ];
};

/* Cara de frente con la expresión dada. */
const face = (x: number, y: number, r: number, brows: string, eyes: string, mouth: string) =>
  `${E(x, y, r, r * 1.15)}${brows}${eyes}M${x} ${y - r * 0.1}l-4 ${r * 0.35}h7${mouth}`;

/** Contorno único de varias piezas superpuestas: primero el borde grueso y encima el relleno. */
const silhouette = (parts: string[]) => {
  const all = parts.map((d) => `<path d="${d}"/>`).join("");
  return `<g fill="currentColor" stroke="currentColor" stroke-width="6" stroke-linejoin="round">${all}</g><g fill="var(--surface)" stroke="none">${all}</g>`;
};

/** Tres tramos de cada dedo, cada uno más corto y delgado. */
const FINGERS = [
  [128, 108, -0.14, 26],
  [146, 100, -0.04, 31],
  [164, 99, 0.07, 29],
  [182, 104, 0.2, 22],
].map(([x, y, a, len]) => {
  let px = x,
    py = y;
  return [1, 0.74, 0.6].map((f, i) => {
    const nx = px + Math.sin(a) * len * f,
      ny = py - Math.cos(a) * len * f;
    const d = C(px, py, nx, ny, 9 - i, 8 - i);
    px = nx;
    py = ny;
    return d;
  });
});
const PALM = "M120 112q36-22 72-8l6 68q-30 22-62 14z";
const THUMB = [C(132, 172, 102, 140, 15, 11), C(102, 140, 88, 112, 11, 9)];

export const DEMOS2: Record<string, Demo> = {
  "dib-persp1": {
    stages: [
      { t: "Traza el horizonte: la altura de tus ojos.", d: ["M10 90H310"] },
      { t: "Pon un punto de fuga sobre el horizonte.", d: [D(160, 90)] },
      { t: "Dibuja caras de frente: rectángulos sin inclinar.", d: [R(30, 120, 60, 60), R(230, 20, 50, 40)] },
      {
        t: "Lleva las esquinas hacia el punto de fuga.",
        d: ["M90 120L160 90M90 180L160 90M30 120L160 90M230 60L160 90M230 20L160 90M280 60L160 90"],
        faint: true,
      },
      {
        t: "Corta la profundidad con líneas rectas y repasa.",
        d: ["M30 120l26-6M90 120l14-6M90 180l14-18M56 114h48v48", "M230 20l-17.5 17.5v30h37.5L280 60M230 60l-17.5 7.5"],
      },
    ],
    mistakes: [
      m(
        "Cada caja con su propio punto",
        "M15 60h30v30H15zM45 60l30-35M45 90l40-10M100 40h30v30h-30zM100 40L80 10M100 70L70 60",
        "Un solo punto de fuga",
        `M15 60h30v30H15zM105 60h30v30h-30z${D(75, 30)}M45 60L75 30M15 60L75 30M105 60L75 30M135 60L75 30`,
      ),
      m("Verticales inclinadas", "M40 85L30 30h50l12 55zM80 30l40-10", "Verticales a plomo", "M35 85V30h50v55zM85 30l35-15v45L85 85"),
    ],
  },
  "dib-persp2": {
    stages: [
      { t: "Horizonte con dos puntos de fuga, muy separados.", d: ["M5 80H315", D(15, 80), D(305, 80)] },
      { t: "Empieza por la arista vertical más cercana.", d: ["M160 60V180"] },
      { t: "Une sus extremos con los dos puntos.", d: ["M160 60L15 80L160 180M160 60L305 80L160 180"], faint: true },
      { t: "Cierra los lados con verticales.", d: ["M95 69v66M225 69v66M160 60L95 69M160 60l65 9M160 180L95 135M160 180l65-45"] },
    ],
    mistakes: [
      m(
        "Puntos muy juntos: se deforma",
        `${D(55, 30)}${D(95, 30)}M75 50v40M75 50L55 30M75 50l20-20M75 90L55 30M75 90l20-60`,
        "Puntos separados",
        `${D(5, 40)}${D(145, 40)}M75 25v55M75 25L40 33M75 25l35 8M75 80L40 60M75 80l35-20M40 33v27M110 33v27`,
      ),
      m(
        "Un lado paralelo y otro en fuga",
        "M40 70h40V30H40zM80 30l50 10M80 70l50-20",
        "Los dos lados hacia un punto",
        "M70 25v55l-35-18V35zM70 25l40 10v27L70 80",
      ),
    ],
  },
  "dib-profundidad": {
    stages: [
      { t: "Fondo: formas pequeñas, altas en el papel y suaves.", d: ["M10 110L70 60l40 40 50-55 70 70 40-35 40 30"], faint: true },
      { t: "Plano medio: tamaño y detalle intermedios.", d: ["M10 140q70-30 150 0t150-10", "M230 135v-25l-14 0 14-28 14 28h-14"] },
      {
        t: "Primer plano: grande, oscuro y cortado por el borde.",
        d: ["M10 215c10-40 25-55 30-85M40 215c0-30 20-55 40-60M20 215c-2-20 2-35 12-45", E(285, 190, 40, 30)],
      },
      {
        t: "Refuerza con tono: lo lejano claro, lo cercano oscuro.",
        d: [],
        fill: [
          { d: "M10 110L70 60l40 40 50-55 70 70 40-35 40 30v20H10z", o: 0.1 },
          { d: "M10 140q70-30 150 0t150-10v85H10z", o: 0.18 },
          { d: E(285, 190, 40, 30), o: 0.55 },
        ],
      },
    ],
    mistakes: [
      m(
        "Todo del mismo tamaño",
        "M20 70l15-30 15 30zM60 70l15-30 15 30zM100 70l15-30 15 30z",
        "Más lejos, más pequeño y más alto",
        "M10 90l28-60 28 60zM70 70l18-38 18 38zM115 52l10-22 10 22z",
      ),
      m(
        "Los planos no se tocan",
        `${E(30, 30, 16, 16)}${E(75, 55, 16, 16)}${E(120, 80, 16, 16)}`,
        "Se superponen",
        `${E(95, 40, 14, 14)}${E(75, 50, 20, 20)}${E(50, 62, 28, 28)}`,
      ),
    ],
  },
  "dib-cabeza": {
    stages: [
      { t: "Un círculo para el cráneo y un óvalo aplastado en el costado.", d: [E(150, 90, 65, 65), E(178, 92, 28, 40)], faint: true },
      { t: "Línea central que sigue la curva: marca hacia dónde mira.", d: ["M135 27C105 60 105 130 118 172"], faint: true },
      {
        t: "Cejas, base de la nariz y mentón: tres partes casi iguales.",
        d: ["M87 82q35 14 88 4", "M96 128q30 8 72 0", "M118 172l18 2"],
        faint: true,
      },
      { t: "Baja la mandíbula desde el óvalo hasta el mentón.", d: ["M88 100q2 50 30 72 20 4 46-22l14-20"] },
      {
        t: "Ojos a media altura de la cabeza, orejas entre ceja y nariz.",
        d: [
          "M95 98q10-8 20 0q-10 6-20 0M135 101q11-8 23 0q-12 7-23 0",
          "M118 105l-8 24 12 2",
          "M110 148q14 6 30 0",
          "M180 90c18-6 18 32 0 34",
        ],
      },
    ],
    mistakes: [
      m(
        "Ojos en la frente",
        `${E(75, 52, 32, 42)}M62 28h8M80 28h8M75 45v18M66 75h18`,
        "Ojos a la mitad",
        `${E(75, 52, 32, 42)}M60 52h10M80 52h10M75 55v16M66 80h18`,
      ),
      m(
        "Cara pegada a un círculo plano",
        `${E(75, 50, 36, 36)}M62 45h6M82 45h6M65 65q10 6 20 0`,
        "Cráneo y mandíbula",
        `${E(75, 40, 34, 32)}M45 52q4 30 30 42q26-12 30-42M62 45h6M82 45h6M66 70h18`,
      ),
    ],
  },
  "dib-rostro": {
    stages: [
      {
        t: "La misma base sirve para caras distintas: redonda, cuadrada y alargada.",
        d: [E(60, 70, 36, 38), "M128 40h64v46l-18 26h-28l-18-26z", E(260, 75, 26, 48)],
      },
      { t: "Calma: cejas rectas, boca suave.", d: [face(45, 165, 28, "M28 153h13M49 153h13", `${D(35, 160)}${D(55, 160)}`, "M34 183h22")] },
      {
        t: "Alegría: ojos que se cierran y boca hacia arriba.",
        d: [face(122, 165, 28, "M105 149q7-6 13 0M126 149q7-6 13 0", "M107 161q5-6 10 0M127 161q5-6 10 0", "M108 179q14 17 28 0z")],
      },
      {
        t: "Tristeza: la parte interior de las cejas sube.",
        d: [face(199, 165, 28, "M183 155l13-8M202 147l13 8", `${D(189, 161)}${D(209, 161)}`, "M189 186q10-9 20 0")],
      },
      {
        t: "Sorpresa: cejas arriba, ojos y boca abiertos.",
        d: [face(276, 165, 28, "M259 148q7-8 13 0M280 148q7-8 13 0", `${E(266, 160, 4, 5)}${E(286, 160, 4, 5)}`, E(276, 184, 7, 10))],
      },
    ],
    mistakes: [
      m(
        "Solo cambia la boca",
        `${E(75, 50, 30, 36)}M62 35h10M78 35h10${D(67, 45)}${D(83, 45)}M62 65q13 14 26 0`,
        "Cambian cejas, ojos y boca",
        `${E(75, 50, 30, 36)}M60 34q7-8 14-1M76 33q7-7 14 1M62 46q5-6 10 0M78 46q5-6 10 0M60 62q15 20 30 0z`,
      ),
      m(
        "Simetría exacta, sin vida",
        `${E(75, 50, 30, 36)}M60 36h12M78 36h12${D(66, 46)}${D(84, 46)}M65 68h20`,
        "Una ceja más alta",
        `${E(75, 50, 30, 36)}M60 38l12 0M78 34l12-6${D(66, 46)}${D(84, 46)}M65 68q14 4 22-6`,
      ),
    ],
  },
  "dib-figura": {
    stages: [
      { t: "Línea de acción: una sola curva que resume la pose.", d: ["M165 20C190 70 140 120 150 205"] },
      {
        t: "Cabeza, tórax y pelvis como tres masas sobre esa línea.",
        d: [E(167, 34, 14, 17), E(170, 80, 27, 30), E(154, 122, 23, 17)],
        faint: true,
      },
      {
        t: "Extremidades simples, con articulaciones marcadas.",
        d: [
          "M148 66L112 92 98 60M194 70l22 40 6 36",
          "M142 132l-18 38-4 36M166 134l8 36-14 36",
          D(112, 92),
          D(216, 110),
          D(124, 170),
          D(174, 170),
        ],
      },
      { t: "Cuerpos distintos, misma construcción: baja, ancha o alta.", d: [...person(52, 130, 0.75), ...person(268, 185, 0.7)] },
    ],
    mistakes: [
      m(
        "Tiesa como un soldado",
        `${E(75, 15, 9, 11)}M75 26v40M75 35L55 55M75 35l20 20M75 66L62 95M75 66l13 29`,
        "Con línea de acción",
        `${E(84, 14, 9, 11)}M82 25q-14 22-10 42M80 33L55 22M80 35l26 14M72 67L50 92M72 67l20 14-6 16`,
      ),
      m(
        "Cabeza enorme sin querer",
        `${E(75, 28, 24, 26)}M75 54v22M75 60l-18 10M75 60l18 10M75 76l-10 20M75 76l10 20`,
        "Unas 7 cabezas de alto",
        `${E(75, 11, 6, 7)}M75 18v36M75 26l-16 22M75 26l16 22M75 54l-9 42M75 54l9 42`,
      ),
    ],
  },
  "dib-manos": {
    art:
      silhouette([PALM, ...THUMB, ...FINGERS.flat()]) +
      `<path d="M124 108q34-16 64-4M140 128q-8 24 2 46M140 150q22-10 46-8" fill="none" stroke="currentColor" stroke-width="1.5" opacity=".55"/>`,
    stages: [
      { t: "La palma es un bloque ligeramente más largo que ancho.", d: ["M120 110l70-6 6 68-62 14z"], faint: true },
      { t: "El pulgar nace de una cuña en el costado, en dos tramos.", d: THUMB },
      { t: "Los nudillos siguen un arco; el dedo medio es el más largo.", d: ["M120 112q36-22 72-8"], faint: true },
      { t: "Cada dedo son tres tramos, cada uno más corto y delgado.", d: FINGERS.flat() },
      {
        t: "La misma construcción para otros gestos: puño y señalar.",
        d: [
          "M228 138q0-14 16-14h40q14 0 14 16v26q-4 20-22 24h-28q-18-8-20-30z",
          C(240, 130, 240, 150, 8, 8),
          C(256, 128, 256, 150, 8, 8),
          C(272, 129, 272, 150, 8, 8),
          C(228, 160, 268, 168, 11, 8),
          "M18 150h38v40H18z",
          C(52, 156, 96, 156, 7, 6),
          C(56, 171, 70, 171, 7, 7),
          C(56, 184, 68, 184, 6, 6),
        ],
      },
    ],
    mistakes: [
      m(
        "Dedos como salchichas iguales",
        "M40 90V40q6-8 12 0v50M56 90V40q6-8 12 0v50M72 90V40q6-8 12 0v50M88 90V40q6-8 12 0v50",
        "Largos distintos, en arco",
        "M40 92V48q6-8 12 0M56 92V34q6-8 12 0v58M72 92V28q6-8 12 0v64M88 92V36q6-8 12 0v56M40 92h60",
      ),
      m(
        "Pulgar pegado como un dedo más",
        "M50 90V55h50v35zM50 55V30M62 55V25M74 55V22M86 55V25M100 55V30",
        "Pulgar desde el costado",
        "M55 92V52h45v40zM55 80L32 62l-6-18M58 52V28M70 52V22M84 52V24M98 52V32",
      ),
    ],
  },
  "dib-animales": {
    stages: [
      { t: "Tres masas: cabeza, pecho y cadera.", d: [E(80, 80, 28, 26), E(150, 110, 45, 38), E(220, 112, 38, 32)], faint: true },
      { t: "Une con el lomo y la barriga.", d: ["M100 62q30 22 60 12 40-4 75 14M95 100q10 40 45 46 40 6 90-8"] },
      {
        t: "Patas como palancas: marca las articulaciones.",
        d: ["M130 142l-8 30 4 30M165 146l4 26-4 30M212 140l20 30-10 32M245 130l8 34-6 38"],
      },
      {
        t: "Orejas, hocico y cola dan el carácter.",
        d: ["M66 58l-6-26 24 20M92 55l14-22 4 30M54 82q-16 6-2 16l26 4", "M256 108q40-6 34-60", D(70, 74)],
      },
    ],
    mistakes: [
      m(
        "Patas como palos rectos",
        `${E(75, 45, 40, 22)}M50 60v35M65 65v30M90 65v30M105 60v35`,
        "Con articulaciones",
        `${E(75, 45, 40, 22)}M50 60l8 18-4 18M68 66l-6 14 4 16M92 66l10 14-6 16M108 58l8 20-6 18`,
      ),
      m(
        "Cuerpo de una sola salchicha",
        `${E(75, 55, 55, 20)}`,
        "Pecho, cintura y cadera",
        "M25 45q22-22 45-4 18 12 38-4 26 0 22 30-18 20-40 2-22 6-42 6-30-8-23-30z",
      ),
    ],
  },
  "dib-miniaturas": {
    stages: [
      {
        t: "Haz varios recuadros pequeños con la misma proporción.",
        d: [R(15, 25, 90, 65), R(115, 25, 90, 65), R(215, 25, 90, 65), R(60, 120, 90, 65), R(170, 120, 90, 65)],
      },
      {
        t: "Cambia dónde va el sujeto y el horizonte.",
        d: ["M15 70h90M115 45h90M215 68h90", E(60, 60, 10, 10), E(145, 60, 16, 16), E(280, 58, 8, 8)],
      },
      { t: "Prueba planos: muy cerca, medio y lejano.", d: [E(105, 160, 30, 30), "M170 165h90", E(215, 155, 6, 9)] },
      { t: "Elige una y márcala antes de dibujar en grande.", d: [R(111, 21, 98, 73)] },
    ],
    mistakes: [
      m(
        "Sujeto en el centro, horizonte a la mitad",
        `${R(15, 10, 120, 80)}M15 50h120${E(75, 50, 12, 12)}`,
        "Sujeto en un tercio",
        `${R(15, 10, 120, 80)}M15 65h120${E(55, 55, 14, 14)}`,
      ),
      m(
        "Detallar la miniatura",
        `${R(15, 10, 120, 80)}${E(75, 50, 25, 25)}M60 45h6M85 45h6M65 62q10 6 20 0M50 30l10 8M90 26l-8 10`,
        "Solo manchas y formas",
        `${R(15, 10, 120, 80)}${E(55, 52, 20, 24)}M15 68l40-12 80 16`,
      ),
    ],
  },
  "dib-color": {
    stages: [
      {
        t: "Entintado: repasa el boceto con línea firme, gruesa por fuera.",
        d: [E(160, 100, 60, 60), "M160 40q-4-22 16-26", "M135 92q8-8 16 0M172 92q8-8 16 0M140 122q20 16 42 0"],
      },
      { t: "Color plano en una capa debajo de la línea.", d: [], art: `<circle cx="160" cy="100" r="58" fill="#f4a261"/>` },
      {
        t: "Una capa de sombra: el mismo color, más oscuro.",
        d: [],
        art: `<path d="M205 65a58 58 0 0 1-85 82c45 8 92-30 85-82z" fill="#c4622d"/>`,
      },
      { t: "Un brillo pequeño en el lado de la luz.", d: [], art: `<ellipse cx="135" cy="68" rx="14" ry="9" fill="#ffe1bd"/>` },
    ],
    mistakes: [
      {
        badText: "Color que se sale y tapa la línea",
        bad: "",
        goodText: "Color debajo de la línea",
        good: "",
        badArt: `<circle cx="75" cy="50" r="32" fill="none" stroke="#222" stroke-width="3"/><circle cx="84" cy="44" r="32" fill="#f4a261"/>`,
        goodArt: `<circle cx="75" cy="50" r="32" fill="#f4a261" stroke="#222" stroke-width="3"/>`,
      },
      {
        badText: "Sombrear con negro: ensucia",
        bad: "",
        goodText: "Sombra con el color más oscuro",
        good: "",
        badArt: `<circle cx="75" cy="50" r="32" fill="#f4a261"/><path d="M98 28a32 32 0 0 1-45 46c25 4 50-16 45-46z" fill="#000" opacity=".7"/>`,
        goodArt: `<circle cx="75" cy="50" r="32" fill="#f4a261"/><path d="M98 28a32 32 0 0 1-45 46c25 4 50-16 45-46z" fill="#c4622d"/>`,
      },
    ],
  },
  "dib-final": {
    stages: [
      { t: "Miniatura elegida: decide sujeto, fondo y luz.", d: [R(20, 30, 80, 60), E(45, 65, 10, 14), "M20 70h80"], faint: true },
      {
        t: "Boceto de construcción en grande.",
        d: [R(120, 20, 185, 180), E(180, 100, 25, 25), E(180, 155, 32, 30), "M120 165h185", "M250 165V105l-22 0 22-45 22 45h-22"],
        faint: true,
      },
      {
        t: "Línea final sobre el boceto.",
        d: [E(180, 100, 25, 25), "M150 185q0-60 30-60t30 60", "M165 80l-4-18 16 10M198 80l8-18-18 10", D(172, 98), D(190, 98)],
      },
      {
        t: "Color y sombras: primero planos, luego volumen.",
        d: [],
        fill: [
          { d: E(180, 100, 25, 25), o: 0.25 },
          { d: "M150 185q0-60 30-60t30 60z", o: 0.4 },
          { d: "M120 165h185v35H120z", o: 0.12 },
        ],
      },
    ],
    mistakes: [
      m(
        "Empezar entintando sin boceto",
        `${E(75, 30, 20, 20)}M55 95L70 50M80 50l40 45`,
        "Construcción y después línea",
        `${E(75, 25, 18, 18)}${E(75, 65, 24, 24)}M51 95q0-48 24-48t24 48`,
      ),
      m(
        "Terminar un detalle antes que el resto",
        `${E(75, 45, 30, 30)}M62 40h8M82 40h8M64 58q11 8 22 0M70 46l4 6`,
        "Avanzar todo a la vez",
        `${E(75, 35, 22, 22)}M45 95q5-40 30-40t30 40M15 85h120`,
      ),
    ],
  },
};
