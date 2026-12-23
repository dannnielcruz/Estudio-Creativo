import { DEMOS2 } from "./demos2";
import { DEMOS_FOTO } from "./demosFoto";
import { DEMOS_VIDEO } from "./demosVideo";
import { DEMOS_UX } from "./demosUx";
import { DEMOS_LAMINAS } from "./demosLaminas";
import { mk, sw, tx } from "./demoKit";

/** Demostraciones de dibujo por etapas (lienzo 320×220) y errores comunes lado a lado. */

export interface Stage {
  /** Qué se hace en esta etapa. */
  t: string;
  /** Trazos en orden. */
  d: string[];
  /** Marcado SVG a color (ruedas, muestras, texto). */
  art?: string;
  /** Trazos de construcción (finos y tenues). */
  faint?: boolean;
  /** Manchas de valor. */
  fill?: { d: string; o: number }[];
}
export interface Mistake {
  bad: string;
  good: string;
  badText: string;
  goodText: string;
  /** Versión con tonos (marcado SVG), cuando la lección enseña valor. */
  badArt?: string;
  goodArt?: string;
}
export interface Demo {
  stages: Stage[];
  /** Color de los trazos sobre una lámina (no cambia con el tema). */
  ink?: string;
  /** Autor y licencia de la imagen usada. */
  credit?: string;
  /** Cada etapa sustituye a la anterior en vez de sumarse. */
  swap?: boolean;
  mistakes: Mistake[];
  /** Nombres de las zonas sobre el ejemplo terminado (marcado SVG). */
  zones?: string;
  /** Ejemplo terminado con sombreado continuo (marcado SVG); si falta, se muestran los trazos. */
  art?: string;
  /** Obra aparte que se puede ver junto al ejemplo terminado, con su propio crédito. */
  other?: { art: string; credit: string; note: string };
}

/** Óvalo como trazo cerrado. */
export const oval = (cx: number, cy: number, rx: number, ry: number) =>
  `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 ${-rx * 2} 0`;
const rect = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h${-w}z`;
const dot = (x: number, y: number) => oval(x, y, 3, 3);

// Los errores se dibujan en un recuadro de 150×100.
const m = (badText: string, bad: string, goodText: string, good: string): Mistake => ({ badText, bad, goodText, good });

/** Sector de rueda de color (centro 160,110). */
const wedge = (i: number, r = 90, inner = 40) => {
  const at = (deg: number, rad: number) =>
    `${(160 + rad * Math.cos((deg * Math.PI) / 180)).toFixed(1)} ${(110 + rad * Math.sin((deg * Math.PI) / 180)).toFixed(1)}`;
  const a = i * 30 - 105,
    b = a + 30;
  return `<path d="M${at(a, r)}A${r} ${r} 0 0 1 ${at(b, r)}L${at(b, inner)}A${inner} ${inner} 0 0 0 ${at(a, inner)}Z" fill="hsl(${i * 30} 80% 55%)"/>`;
};
const wheel = (ids: number[]) => ids.map((i) => wedge(i)).join("");
const ALL = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
export const DEMOS: Record<string, Demo> = {
  ...DEMOS2,
  ...DEMOS_FOTO,
  ...DEMOS_VIDEO,
  ...DEMOS_UX,
  ...DEMOS_LAMINAS,
  "color-rueda": {
    stages: [
      { t: "Primarios de la rueda: rojo, verde y azul están repartidos en tres puntos.", d: [], art: wheel([0, 4, 8]) },
      { t: "Entre ellos quedan los secundarios: amarillo, cian y magenta.", d: [], art: wheel([2, 6, 10]) },
      { t: "Los terciarios completan los doce tonos.", d: [], art: wheel([1, 3, 5, 7, 9, 11]) },
      {
        t: "Un mismo tono cambia en saturación (gris a puro) y en claridad.",
        d: [],
        art:
          wheel(ALL) +
          [20, 40, 60, 80].map((s, i) => sw(10, 20 + i * 48, `hsl(220 ${s}% 55%)`, 40, 40)).join("") +
          [25, 45, 65, 85].map((l, i) => sw(270, 20 + i * 48, `hsl(220 80% ${l}%)`, 40, 40)).join(""),
      },
    ],
    mistakes: [
      mk(
        "Todo a máxima saturación: cansa",
        sw(10, 20, "#ff0033", 40, 60) + sw(55, 20, "#00e5ff", 40, 60) + sw(100, 20, "#ffea00", 40, 60),
        "Un tono fuerte y el resto apagado",
        sw(10, 20, "#e8e4dc", 40, 60) + sw(55, 20, "#8a8f98", 40, 60) + sw(100, 20, "#ff5533", 40, 60),
      ),
      mk(
        "Texto y fondo con la misma claridad",
        sw(10, 20, "#d94040", 130, 60) + `<text x="75" y="56" font-size="20" text-anchor="middle" fill="#3d8f3d">Hola</text>`,
        "Claro sobre oscuro",
        sw(10, 20, "#1f2a44", 130, 60) + `<text x="75" y="56" font-size="20" text-anchor="middle" fill="#fff4d6">Hola</text>`,
      ),
    ],
  },
  "color-armonias": {
    stages: [
      {
        t: "Análogos: vecinos en la rueda. Calmados y unidos.",
        d: [],
        art: wheel([6, 7, 8]) + [200, 220, 240].map((h, i) => sw(20 + i * 52, 190, `hsl(${h} 70% 50%)`, 48, 24)).join(""),
      },
      { t: "Complementarios: opuestos. Mucho contraste.", d: [], art: wheel([1, 7]) },
      { t: "Tríada: tres tonos separados por igual.", d: [], art: wheel([0, 4, 8]) },
      {
        t: "Regla 60-30-10: un color domina, otro acompaña y uno pequeño resalta.",
        d: [],
        art: sw(20, 60, "#1f2a44", 168, 100) + sw(188, 60, "#7c8db5", 84, 100) + sw(272, 60, "#ffb347", 28, 100),
      },
    ],
    mistakes: [
      mk(
        "Cinco colores a partes iguales",
        ["#e63946", "#f4a261", "#2a9d8f", "#457b9d", "#8338ec"].map((c, i) => sw(5 + i * 29, 20, c, 27, 60)).join(""),
        "60-30-10",
        sw(5, 20, "#264653", 90, 60) + sw(95, 20, "#2a9d8f", 40, 60) + sw(135, 20, "#e9c46a", 12, 60),
      ),
      mk(
        "Complementarios puros juntos: vibran",
        sw(10, 20, "#ff0000", 65, 60) + sw(75, 20, "#00d000", 65, 60),
        "Uno apagado, el otro fuerte",
        sw(10, 20, "#4d6b4d", 100, 60) + sw(110, 20, "#e8503a", 30, 60),
      ),
    ],
  },
  "tipo-jerarquia": {
    stages: [
      {
        t: "Sin jerarquía: todo mide igual y nada llama.",
        d: [],
        art: tx(30, 60, "Feria de diseño", 16) + tx(30, 90, "Sábado 10 h", 16) + tx(30, 120, "Entrada libre", 16),
      },
      {
        t: "Título grande y grueso: es lo primero que se lee.",
        d: [],
        art: tx(30, 60, "Feria de diseño", 30, 'font-weight="800"') + tx(30, 90, "Sábado 10 h", 16) + tx(30, 120, "Entrada libre", 16),
      },
      {
        t: "Agrupa lo relacionado y deja aire entre grupos.",
        d: [],
        art: tx(30, 60, "Feria de diseño", 30, 'font-weight="800"') + tx(30, 120, "Sábado 10 h", 16) + tx(30, 140, "Entrada libre", 16),
      },
      {
        t: "Un acento de color para una sola cosa.",
        d: [],
        art:
          tx(30, 60, "Feria de diseño", 30, 'font-weight="800"') +
          tx(30, 120, "Sábado 10 h", 16) +
          `<rect x="26" y="135" width="120" height="26" rx="13" fill="#7c5cff"/><text x="86" y="153" font-size="14" text-anchor="middle" fill="#fff" font-family="system-ui,sans-serif">Entrada libre</text>`,
      },
    ],
    mistakes: [
      mk(
        "Cuatro tipos de letra distintos",
        `<text x="8" y="30" font-size="18" font-family="serif">Oferta</text><text x="8" y="52" font-size="18" font-family="monospace">Hoy</text><text x="8" y="74" font-size="18" font-family="cursive">Solo aquí</text><text x="8" y="94" font-size="14" font-family="fantasy">Ven</text>`.replace(
          /<text /g,
          '<text fill="currentColor" ',
        ),
        "Una familia, dos pesos",
        tx(8, 36, "Oferta", 26, 'font-weight="800"') + tx(8, 60, "Solo aquí, hoy", 14),
      ),
      mk(
        "Centrado y justificado a la vez",
        tx(75, 30, "Título", 18, 'text-anchor="middle"') +
          tx(8, 55, "texto a la izquierda", 12) +
          tx(142, 75, "a la derecha", 12, 'text-anchor="end"'),
        "Una sola alineación",
        tx(8, 30, "Título", 18, 'font-weight="700"') + tx(8, 55, "texto alineado", 12) + tx(8, 75, "a la izquierda", 12),
      ),
    ],
  },

  "dib-trazo": {
    stages: [
      { t: "Marca el punto de salida y el de llegada.", d: [dot(40, 50), dot(280, 50), dot(40, 110), dot(280, 110)] },
      { t: "Ensaya en el aire y traza de un solo movimiento, mirando la llegada.", d: ["M40 50L280 50"] },
      { t: "Repite: la segunda suele salir mejor que la primera.", d: ["M40 110L280 110"] },
      { t: "Ondas: mismo ritmo de principio a fin, sin parar.", d: ["M40 170c20-35 40-35 60 0s40 35 60 0 40-35 60 0 40 35 60 0"] },
    ],
    mistakes: [
      m("Trocitos repasados", "M15 52l25-4m-8 6l30-6m-6 4l28-2m-8-2l30 6m-6-4l32 2", "Un solo trazo", "M15 50L135 50"),
      m("Mirar la punta: la línea se curva", "M15 70Q55 20 135 45", "Mirar la llegada", "M15 70L135 45"),
    ],
  },
  "dib-ovalos": {
    stages: [
      { t: "Dibuja el cuadro que contendrá el óvalo.", d: [rect(60, 40, 200, 130)], faint: true },
      { t: "Marca el centro de cada lado.", d: [dot(160, 40), dot(260, 105), dot(160, 170), dot(60, 105)] },
      { t: "Gira la mano en el aire y baja: el óvalo toca las cuatro marcas.", d: [oval(160, 105, 100, 65)] },
      { t: "Aplasta: el mismo círculo visto cada vez más de lado.", d: [oval(160, 105, 100, 32), oval(160, 105, 100, 10)] },
    ],
    mistakes: [
      m("Con punta, como una hoja", "M20 50Q75 5 130 50Q75 95 20 50", "Extremos redondeados", oval(75, 50, 55, 30)),
      m("No cierra", "M130 50C130 85 20 85 20 50S105 8 118 30", "Cierra donde empezó", oval(75, 50, 55, 32)),
    ],
  },
  "dib-presion": {
    stages: [
      { t: "Traza las dos figuras suaves, del mismo grosor.", d: [oval(100, 100, 55, 55), oval(235, 110, 45, 30)], faint: true },
      { t: "Lo cercano: repasa con línea gruesa.", d: [oval(100, 100, 55, 55)] },
      { t: "Lo lejano: línea fina y ligera.", d: [oval(235, 110, 45, 30)], faint: true },
      { t: "Peso: engrosa donde toca el suelo.", d: ["M62 150q38 16 76 0", "M65 154q35 14 70 0"] },
    ],
    mistakes: [
      m(
        "Todo igual: se ve plano",
        oval(50, 50, 28, 28) + oval(105, 50, 28, 28),
        "Lo cercano más grueso",
        `${oval(50, 55, 30, 30)}M26 78q24 14 48 0M28 81q22 11 44 0${oval(112, 45, 18, 18)}`,
      ),
      m(
        "Repasar muchas veces",
        "M20 52q50-30 110 0M22 48q50-22 108 6M18 55q55-35 112-4",
        "Presionar más en un trazo",
        "M20 52q55-32 110 0M45 40q30-12 60 0",
      ),
    ],
  },
  "dib-formas": {
    stages: [
      { t: "Encuentra la forma grande: el cuerpo de la taza es un rectángulo.", d: [rect(90, 60, 110, 120)], faint: true },
      { t: "La boca y la base son óvalos.", d: [oval(145, 60, 55, 16), "M90 180c10 20 100 20 110 0"] },
      { t: "El asa es medio óvalo al costado.", d: ["M200 90c45-5 45 60 0 58", "M200 103c22 0 22 33 0 32"] },
      { t: "Define el contorno final sobre las formas.", d: ["M90 60v120c10 20 100 20 110 0V60"] },
    ],
    mistakes: [
      m(
        "Base plana: la taza no apoya",
        `${oval(75, 25, 35, 10)}M40 25v55h70V25`,
        "Base curva como la boca",
        `${oval(75, 25, 35, 10)}M40 25v55c8 14 62 14 70 0V25`,
      ),
      m("Empezar por el detalle", "M95 35c25-4 25 35 0 33", "Empezar por la forma grande", rect(45, 20, 60, 65)),
    ],
  },
  "dib-proporcion": {
    stages: [
      { t: "Elige una unidad.", d: [rect(40, 30, 40, 40)] },
      { t: "Cuenta cuántas caben: 2 de ancho.", d: ["M140 30h80", "M140 24v12M180 24v12M220 24v12"], faint: true },
      { t: "Y 3 de alto.", d: ["M130 40v120", "M124 40h12M124 80h12M124 120h12M124 160h12"], faint: true },
      { t: "Une las marcas: la figura sale proporcionada.", d: [rect(140, 40, 80, 120)] },
    ],
    mistakes: [
      m(
        "A ojo: cada lado mide distinto",
        "M30 20l70 8-6 62-72-14z",
        "Puntos primero, líneas después",
        `${rect(35, 20, 70, 65)}${dot(35, 20)}${dot(105, 20)}${dot(105, 85)}${dot(35, 85)}`,
      ),
      m("Los lados se abren", "M55 15L30 90h90L95 15z", "Verticales paralelas", rect(45, 15, 60, 75)),
    ],
  },
  "dib-negativo": {
    stages: [
      { t: "Dos masas suaves: cabeza y cuerpo.", d: [oval(130, 65, 30, 30), oval(165, 135, 60, 45)], faint: true },
      {
        t: "Añade pico, cola y patas con líneas simples.",
        d: ["M102 58l-28 8 28 10", "M220 120l50-22-30 46", "M150 180v28M185 178v30"],
        faint: true,
      },
      {
        t: "Une todo con un contorno.",
        d: ["M103 55c8-28 52-28 58 2 4 20 34 22 64 42l45-1-35 40c-6 36-42 45-74 42-44-4-62-34-56-60 3-15-6-20-5-35z"],
      },
      { t: "Mira los huecos: entre las patas y bajo la cola.", d: [dot(143, 52)], fill: [{ d: "M150 180h35v28h-35z", o: 0.18 }] },
    ],
    mistakes: [
      m("Contorno directo y rígido", "M25 80L35 20l25 30 40-30 30 60z", "Primero las masas", oval(60, 35, 18, 18) + oval(85, 65, 35, 26)),
      m(
        "Construcción muy marcada: no se puede corregir",
        oval(60, 35, 18, 18) + oval(60, 35, 19, 19) + oval(85, 65, 35, 26) + oval(85, 65, 36, 27),
        "Construcción suave, contorno firme",
        "M45 30c2-20 32-20 34 0 28 6 45 20 45 40-8 22-50 24-70 8-16-14-2-30-9-48z",
      ),
    ],
  },
  "dib-solidos": {
    stages: [
      { t: "Cubo: dibuja un cuadrado.", d: [rect(30, 80, 70, 70)] },
      { t: "Otro igual, desplazado hacia arriba y a un lado.", d: [rect(60, 52, 70, 70)], faint: true },
      { t: "Une las esquinas con aristas paralelas.", d: ["M30 80l30-28M100 80l30-28M100 150l30-28M30 150l30-28"] },
      { t: "Cilindro: dos óvalos iguales y dos lados rectos.", d: [oval(195, 62, 32, 11), oval(195, 148, 32, 11), "M163 62v86M227 62v86"] },
      { t: "Esfera: un círculo y dos óvalos que la rodean.", d: [oval(274, 110, 34, 34), oval(274, 110, 34, 10), oval(274, 110, 10, 34)] },
    ],
    mistakes: [
      m(
        "Base recta en el cilindro",
        `${oval(75, 22, 30, 10)}M45 22v58h60V22`,
        "Base curva",
        `${oval(75, 22, 30, 10)}${oval(75, 80, 30, 10)}M45 22v58M105 22v58`,
      ),
      m(
        "Aristas que se abren",
        "M30 40h45v45H30zM30 40l10-30M75 40l45-12M75 85l45 2",
        "Aristas paralelas",
        "M30 40h45v45H30zM30 40l25-22h45L75 40M100 18v45L75 85",
      ),
    ],
  },
  "dib-luz": {
    art:
      `<defs><radialGradient id="demo-sphere" cx=".33" cy=".3" r=".78"><stop offset="0" stop-color="#fff"/><stop offset=".4" stop-color="#b4b4b4"/><stop offset=".76" stop-color="#363636"/><stop offset="1" stop-color="#777"/></radialGradient></defs>` +
      `<ellipse cx="212" cy="166" rx="72" ry="13" fill="#000" opacity=".3"/><ellipse cx="180" cy="165" rx="34" ry="7" fill="#000" opacity=".45"/>` +
      `<circle cx="170" cy="100" r="65" fill="url(#demo-sphere)"/><circle cx="50" cy="30" r="9" fill="#ffd34d"/><path d="M58 37l40 26" stroke="#e0a800" stroke-width="2.5" fill="none"/>`,
    stages: [
      { t: "Traza el círculo y decide de dónde viene la luz.", d: [oval(170, 100, 65, 65), dot(50, 30), "M58 37l40 26"] },
      {
        t: "Medio tono: toda la zona que no recibe luz directa.",
        d: [],
        fill: [{ d: "M216 54c35 35 20 95-22 108-40 12-80-10-88-48 40 30 110 10 110-60z", o: 0.25 }],
      },
      {
        t: "Sombra propia: una banda curva, lo más oscuro de la esfera.",
        d: [],
        fill: [{ d: "M224 72c14 40-12 84-55 88-22 2-40-6-50-20 55 16 105-18 105-68z", o: 0.4 }],
      },
      { t: "Luz reflejada: deja el borde de abajo un poco más claro.", d: ["M135 156q35 14 68-6"], faint: true },
      {
        t: "Sombra proyectada: óvalo al lado contrario, más oscuro junto a la base.",
        d: [],
        fill: [
          { d: oval(215, 178, 68, 11), o: 0.3 },
          { d: oval(182, 169, 30, 5), o: 0.55 },
        ],
      },
    ],
    mistakes: [
      {
        badText: "Borde oscuro alrededor: parece un aro",
        bad: "",
        badArt: `<circle cx="75" cy="50" r="36" fill="#d8d8d8"/><circle cx="75" cy="50" r="33" fill="none" stroke="#333" stroke-width="7"/>`,
        goodText: "Tonos de un solo lado",
        good: "",
        goodArt: `<radialGradient id="ok-ball" cx=".32" cy=".3" r=".8"><stop offset="0" stop-color="#fff"/><stop offset=".45" stop-color="#aaa"/><stop offset=".8" stop-color="#333"/><stop offset="1" stop-color="#777"/></radialGradient><circle cx="75" cy="50" r="36" fill="url(#ok-ball)"/>`,
      },
      {
        badText: "La sombra flota lejos",
        bad: "",
        badArt: `<circle cx="65" cy="34" r="26" fill="#8a8a8a"/><ellipse cx="100" cy="86" rx="32" ry="7" fill="#555"/>`,
        goodText: "La sombra toca la base",
        good: "",
        goodArt: `<radialGradient id="ok-ball2" cx=".32" cy=".3" r=".8"><stop offset="0" stop-color="#fff"/><stop offset=".55" stop-color="#999"/><stop offset="1" stop-color="#333"/></radialGradient><ellipse cx="85" cy="74" rx="36" ry="8" fill="#777"/><ellipse cx="72" cy="72" rx="16" ry="4" fill="#333"/><circle cx="65" cy="47" r="26" fill="url(#ok-ball2)"/>`,
      },
    ],
    zones: `<g stroke="var(--ws,#7c5cff)" stroke-width="1" fill="none"><path d="M70 82L148 76M70 122L128 118M258 92L212 128M258 128L176 158M258 190L240 180"/></g><g class="school-zones" fill="currentColor"><text x="68" y="84" text-anchor="end">1 luz</text><text x="68" y="124" text-anchor="end">2 medio tono</text><text x="260" y="95">3 sombra propia</text><text x="260" y="131">4 luz reflejada</text><text x="240" y="202" text-anchor="middle">5 sombra proyectada</text></g>`,
  },
  "dib-bodegon": {
    stages: [
      {
        t: "Miniaturas: prueba tres acomodos en pequeño.",
        d: [
          rect(20, 20, 80, 55),
          rect(120, 20, 80, 55),
          rect(220, 20, 80, 55),
          oval(45, 55, 12, 12) + rect(60, 38, 16, 30),
          oval(160, 55, 14, 14) + oval(180, 60, 9, 9),
          rect(235, 35, 14, 33) + oval(275, 58, 11, 11),
        ],
      },
      {
        t: "Construye los objetos grandes con formas simples.",
        d: [rect(95, 100, 45, 90), oval(185, 162, 32, 30), oval(232, 176, 20, 17), "M40 192h245"],
        faint: true,
      },
      { t: "Define el contorno.", d: ["M95 190v-60l12-10v-20h20v20l13 10v60z", oval(185, 162, 32, 30), oval(232, 176, 20, 17)] },
      {
        t: "Sombras grandes del mismo lado, y sombras en la mesa.",
        d: [],
        fill: [
          { d: "M122 120l18 10v60h-18z", o: 0.3 },
          { d: "M196 134c28 14 24 52-6 58 18-16 20-40 6-58z", o: 0.35 },
          { d: oval(215, 193, 48, 5), o: 0.4 },
        ],
      },
    ],
    mistakes: [
      m(
        "Objetos en fila, sin relación",
        rect(10, 45, 22, 35) + oval(70, 65, 16, 16) + oval(125, 65, 16, 16),
        "Que se tapen un poco",
        rect(45, 25, 26, 55) + oval(80, 65, 18, 18) + oval(103, 70, 13, 13),
      ),
      m(
        "Sombras en direcciones distintas",
        `${oval(45, 45, 22, 22)}${oval(25, 72, 22, 5)}${oval(105, 45, 22, 22)}${oval(125, 72, 22, 5)}`,
        "Todas hacia el mismo lado",
        `${oval(45, 45, 22, 22)}${oval(65, 72, 22, 5)}${oval(105, 45, 22, 22)}${oval(125, 72, 22, 5)}`,
      ),
    ],
  },
};
