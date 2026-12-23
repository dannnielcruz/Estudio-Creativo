/** Demostraciones de Dibujo 4 a 6 (lienzo 320×220; errores en 150×100). */
import type { Demo, Mistake } from "./demos";

const E = (cx: number, cy: number, rx: number, ry: number) =>
  `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 ${-rx * 2} 0`;
const R = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h${-w}z`;
const D = (x: number, y: number) => E(x, y, 2.5, 2.5);
const m = (badText: string, bad: string, goodText: string, good: string): Mistake => ({ badText, bad, goodText, good });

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
