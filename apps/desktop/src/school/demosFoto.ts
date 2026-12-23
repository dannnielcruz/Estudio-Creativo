import type { Demo } from "./demos";
import { mk, sw, tx } from "./demoKit";

/** Demostraciones de fotografía: escenas dibujadas (320×220) para mostrar el efecto de cada decisión. */

interface Look {
  /** Desenfoque del fondo. */
  bg?: number;
  /** Largo de la estela de la pelota. */
  trail?: number;
  /** Grano, 0 a 1. */
  noise?: number;
  /** Capa de luz: negativo oscurece, positivo quema. */
  light?: number;
  /** Tinte sobre toda la foto. */
  tint?: string;
  /** Posición horizontal de la persona. */
  x?: number;
  /** Altura del horizonte. */
  horizon?: number;
  /** Giro del horizonte en grados. */
  tilt?: number;
  /** Lado del que llega la luz: oscurece el lado contrario de la persona. */
  side?: "izq" | "frente" | "atras";
}

const blurId = (v: number) => `fb${Math.round(v * 10)}`;

function scene(o: Look = {}): string {
  const { bg = 0, trail = 0, noise = 0, light = 0, tint, x = 110, horizon = 125, tilt = 0, side } = o;
  const f = bg
    ? `<filter id="${blurId(bg)}" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="${bg}"/></filter>`
    : "";
  const trees = [20, 62, 235, 280].map((tx0) => `<path d="M${tx0} ${horizon}l14-44 14 44z" fill="#2f6b4f"/>`).join("");
  const back = `<g${bg ? ` filter="url(#${blurId(bg)})"` : ""}><g transform="rotate(${tilt} 160 ${horizon})"><rect x="-40" y="-40" width="400" height="${horizon + 40}" fill="#8cc4ee"/><rect x="-40" y="${horizon}" width="400" height="140" fill="#7ba05b"/><circle cx="262" cy="42" r="18" fill="#ffe08a"/>${trees}</g></g>`;
  const body = side === "atras" ? "#3a2c33" : "#d9594c";
  const skin = side === "atras" ? "#5b4038" : "#eab491";
  const shade =
    side === "izq"
      ? `<path d="M${x} 82a17 17 0 0 1 0 34zM${x} 118q26 0 26 34v54h-26z" fill="#000" opacity=".38"/>`
      : side === "atras"
        ? `<path d="M${x - 17} 99a17 17 0 0 1 34 0" fill="none" stroke="#ffd27a" stroke-width="3"/>`
        : "";
  const person = `<circle cx="${x}" cy="99" r="17" fill="${skin}"/><path d="M${x - 26} 206v-54q0-34 26-34t26 34v54z" fill="${body}"/>${shade}`;
  const ghosts = trail
    ? [0.75, 0.55, 0.35, 0.18]
        .map((a, i) => `<circle cx="${225 - ((i + 1) * trail) / 4}" cy="170" r="13" fill="#f4c430" opacity="${a * 0.6}"/>`)
        .join("")
    : "";
  const ball = `${ghosts}<circle cx="225" cy="170" r="13" fill="#f4c430"/>`;
  let grain = "";
  for (let i = 0; i < noise * 420; i++) {
    const gx = (i * 137.5) % 320,
      gy = (i * 89.7 + (i % 7) * 13) % 220;
    grain += `<rect x="${gx.toFixed(0)}" y="${gy.toFixed(0)}" width="2.4" height="2.4" fill="${i % 2 ? "#fff" : "#000"}" opacity=".45"/>`;
  }
  const wash = light ? `<rect width="320" height="220" fill="${light > 0 ? "#fff" : "#000"}" opacity="${Math.abs(light)}"/>` : "";
  const color = tint ? `<rect width="320" height="220" fill="${tint}" opacity=".28"/>` : "";
  return `<svg x="0" y="0" width="320" height="220" viewBox="0 0 320 220" overflow="hidden"><defs>${f}</defs>${back}${person}${ball}${wash}${color}${grain}</svg>`;
}

/** La misma escena en el recuadro de 150×100 de los errores. */
const mini = (o: Look, extra = "") => `<svg x="0" y="0" width="150" height="100" viewBox="0 0 320 220">${scene(o)}${extra}</svg>`;
const st = (t: string, art: string) => ({ t, d: [], art });
const thirds = `<path d="M107 0V220M213 0V220M0 73H320M0 147H320" stroke="#fff" stroke-width="2" opacity=".85" fill="none"/>`;
const frame = (x: number, y: number, w: number, h: number) =>
  `<path d="M0 0H320V220H0ZM${x} ${y}v${h}h${w}v${-h}z" fill="#000" opacity=".55" fill-rule="evenodd"/><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="#fff" stroke-width="3"/>`;

/** Histograma dibujado: `h` son alturas de 0 a 1 de izquierda (sombras) a derecha (luces). */
const histogram = (h: number[], x = 20, y = 30, w = 280, hh = 150) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${hh}" rx="10" fill="#1d1d22"/>` +
  h
    .map((v, i) => {
      const bw = (w - 16) / h.length;
      const bh = v * (hh - 16);
      return `<rect x="${x + 8 + i * bw}" y="${y + hh - 8 - bh}" width="${bw - 1.5}" height="${bh}" fill="#e8e8ee"/>`;
    })
    .join("");
const BELL = [0.05, 0.12, 0.25, 0.45, 0.7, 0.9, 1, 0.85, 0.68, 0.5, 0.32, 0.2, 0.1, 0.05];
const LEFT = [1, 0.95, 0.75, 0.55, 0.38, 0.25, 0.16, 0.1, 0.06, 0.04, 0.02, 0.01, 0, 0];
const RIGHT = [...LEFT].reverse();

/** Focal: el sujeto mide igual; cambia cuánto fondo entra y cuánto se deforma la cara. */
const focal = (mm: number) => {
  const s = mm / 50;
  const nose = mm < 35 ? 13 : mm < 70 ? 8 : 6;
  return (
    `<rect width="320" height="220" fill="#8cc4ee"/><rect y="140" width="320" height="80" fill="#7ba05b"/>` +
    `<g transform="translate(160 140) scale(${s}) translate(-160 -140)">${[70, 160, 250].map((c) => `<path d="M${c - 16} 140l16-46 16 46z" fill="#2f6b4f"/>`).join("")}</g>` +
    `<ellipse cx="160" cy="120" rx="${mm < 35 ? 34 : mm < 70 ? 40 : 44}" ry="52" fill="#eab491"/><circle cx="145" cy="108" r="4" fill="#333"/><circle cx="175" cy="108" r="4" fill="#333"/><ellipse cx="160" cy="128" rx="${nose}" ry="${nose + 3}" fill="#d69a75"/><path d="M146 152q14 9 28 0" fill="none" stroke="#8c4a3c" stroke-width="3"/>` +
    sw(10, 10, "#1d1d22", 70, 26) +
    `<text x="45" y="28" font-size="15" text-anchor="middle" fill="#fff" font-family="system-ui, sans-serif">${mm} mm</text>`
  );
};

const SCENES: Record<string, Demo> = {
  "fot-exposicion": {
    stages: [
      st("Muy poca luz: las sombras se cierran y se pierde detalle.", scene({ light: -0.55 })),
      st("Demasiada luz: el cielo y la piel se queman.", scene({ light: 0.55 })),
      st("Exposición correcta: se ve detalle en claros y oscuros.", scene()),
    ],
    mistakes: [
      mk("Quemada: ese blanco ya no se recupera", mini({ light: 0.65 }), "Mejor un poco oscura y aclarar después", mini({ light: -0.15 })),
    ],
  },
  "fot-apertura": {
    stages: [
      st("f/16, hueco pequeño: casi todo sale nítido.", scene()),
      st("f/5.6: el fondo empieza a suavizarse.", scene({ bg: 2 })),
      st("f/1.8, hueco grande: la persona se separa del fondo.", scene({ bg: 6 })),
    ],
    mistakes: [mk("Retrato con el fondo compitiendo", mini({}), "Abre el diafragma (f/2.8 o menos)", mini({ bg: 6 }))],
  },
  "fot-velocidad": {
    stages: [
      st("1/1000 s: la pelota queda congelada en el aire.", scene()),
      st("1/125 s: aparece un poco de estela.", scene({ trail: 40 })),
      st("1/15 s: el movimiento se vuelve una línea.", scene({ trail: 130 })),
    ],
    mistakes: [mk("Foto movida sin querer", mini({ trail: 90, bg: 2 }), "Sube la velocidad", mini({}))],
  },
  "fot-iso": {
    stages: [
      st("ISO 100: imagen limpia; pide mucha luz.", scene()),
      st("ISO 1600: el grano empieza a notarse.", scene({ noise: 0.45 })),
      st("ISO 6400: ruido fuerte y menos detalle.", scene({ noise: 1 })),
    ],
    mistakes: [mk("ISO alto a pleno sol", mini({ noise: 1 }), "ISO bajo cuando hay luz", mini({}))],
  },
  "fot-focal": {
    stages: [
      st("24 mm, gran angular: entra mucho fondo y de cerca la nariz se agranda.", focal(24)),
      st("50 mm: se parece a como vemos.", focal(50)),
      st("85 mm: rasgos proporcionados y fondo más grande; ideal para retrato.", focal(85)),
    ],
    mistakes: [
      mk(
        "Retrato pegado con gran angular",
        `<svg width="150" height="100" viewBox="0 0 320 220">${focal(24)}</svg>`,
        "Aléjate y usa 85 mm",
        `<svg width="150" height="100" viewBox="0 0 320 220">${focal(85)}</svg>`,
      ),
    ],
  },
  "fot-balance": {
    stages: [
      st("Bajo sombra, la cámara puede dejar todo azulado.", scene({ tint: "#1d6fff" })),
      st("Con focos cálidos, todo se va al naranja.", scene({ tint: "#ff8a00" })),
      st("Balance correcto: lo blanco se ve blanco.", scene()),
    ],
    mistakes: [mk("Piel azulada", mini({ tint: "#1d6fff" }), "Sube la temperatura", mini({}))],
  },
  "fot-histograma": {
    stages: [
      st("El histograma cuenta píxeles: sombras a la izquierda, luces a la derecha.", histogram(BELL)),
      st("Todo pegado a la izquierda: foto oscura, sombras sin detalle.", histogram(LEFT)),
      st("Todo pegado a la derecha: luces quemadas.", histogram(RIGHT)),
      st(
        "No hay forma «correcta»: una escena nocturna vive a la izquierda.",
        histogram([0.9, 1, 0.8, 0.45, 0.2, 0.1, 0.08, 0.06, 0.05, 0.05, 0.08, 0.14, 0.2, 0.1]),
      ),
    ],
    mistakes: [
      mk(
        "Columna contra el borde",
        histogram(RIGHT, 10, 10, 130, 80),
        "La curva termina antes del borde",
        histogram(BELL, 10, 10, 130, 80),
      ),
    ],
  },
  "fot-composicion": {
    stages: [
      st("Divide la foto en tres columnas y tres filas.", scene({ x: 160 }) + thirds),
      st("Coloca a la persona en una de las líneas, con aire hacia donde mira.", scene({ x: 107 }) + thirds),
      st("El horizonte en la línea de abajo da protagonismo al cielo.", scene({ x: 107, horizon: 147 }) + thirds),
      st("Centrar también vale cuando buscas simetría o fuerza; que sea decisión.", scene({ x: 160 })),
    ],
    mistakes: [
      mk("Horizonte que parte la foto a la mitad", mini({ horizon: 110 }), "Horizonte en un tercio", mini({ horizon: 147 })),
      mk("Sujeto pegado al borde", mini({ x: 26 }), "Deja aire", mini({ x: 107 })),
    ],
  },
  "fot-luz": {
    stages: [
      st("Luz de frente: plana y pareja, casi sin volumen.", scene({ side: "frente" })),
      st("Luz lateral: marca forma y textura.", scene({ side: "izq" })),
      st("Contraluz: silueta y borde luminoso.", scene({ side: "atras" })),
      st(
        "Hora dorada: baja, cálida y suave, poco después de amanecer o antes de atardecer.",
        scene({ side: "izq", tint: "#ff8a00", horizon: 135 }),
      ),
    ],
    mistakes: [
      mk(
        "Contraluz sin querer: cara oscura",
        mini({ side: "atras", light: -0.2 }),
        "Gira hasta que la luz dé de lado",
        mini({ side: "izq" }),
      ),
    ],
  },
  "fot-encuadre": {
    stages: [
      st("La foto como salió: mucho espacio sin función.", scene({ x: 80, tilt: -6 })),
      st("Endereza el horizonte.", scene({ x: 80 })),
      st("Recorta para acercar lo importante y colocarlo en un tercio.", scene({ x: 80 }) + frame(8, 46, 260, 164)),
    ],
    mistakes: [
      mk(
        "Cortar por las articulaciones o la frente",
        mini({ x: 110 }, frame(60, 96, 200, 100)),
        "Corta por medio brazo o torso, con la cabeza completa",
        mini({ x: 110 }, frame(50, 68, 220, 140)),
      ),
    ],
  },
  "fot-detalle": {
    stages: [
      st("Claridad y textura dan relieve a los medios tonos.", scene()),
      st("Reducir ruido suaviza el grano, pero también el detalle.", scene({ noise: 0.6 })),
      st("Enfoca al final y mira al 100 %.", scene()),
    ],
    mistakes: [mk("Demasiado suavizado: piel de plástico", mini({ bg: 4 }), "Deja algo de textura", mini({ noise: 0.12 }))],
  },
  "fot-estilo": {
    stages: [
      st("Primero corrige: exposición y balance.", scene({ light: -0.3, tint: "#1d6fff" })),
      st("Base limpia y neutra.", scene()),
      st("Después da tu estilo: por ejemplo, cálido y suave.", scene({ tint: "#ff8a00", light: 0.08 })),
      st("Guárdalo como preajuste y repítelo en la serie.", scene({ tint: "#ff8a00", light: 0.08, x: 210 })),
    ],
    mistakes: [
      mk(
        "Cada foto de la serie con otro color",
        mini({ tint: "#1d6fff" }),
        "Un mismo preajuste, con pequeños ajustes",
        mini({ tint: "#ff8a00" }),
      ),
    ],
  },
  "fot-serie": {
    stages: [
      st(
        "Elige un tema y junta muchas fotos.",
        [0, 1, 2, 3, 4, 5, 6, 7].map((i) => sw(20 + (i % 4) * 72, 45 + Math.floor(i / 4) * 72, `hsl(${i * 45} 45% 55%)`, 64, 64)).join(""),
      ),
      st(
        "Descarta repetidas y fallidas; marca las mejores.",
        [0, 1, 2, 3].map((i) => sw(20 + i * 72, 80, `hsl(${i * 30 + 10} 55% 55%)`, 64, 64) + tx(40 + i * 72, 170, "★", 24)).join(""),
      ),
      st(
        "Ordena: una que abre, detalles y una que cierra.",
        sw(20, 60, "#c56b4a", 110, 110) +
          sw(138, 60, "#d99a6c", 50, 52) +
          sw(138, 118, "#a5563f", 50, 52) +
          sw(196, 60, "#8a4a52", 104, 110),
      ),
    ],
    mistakes: [
      mk(
        "Quince fotos casi iguales",
        [0, 1, 2, 3].map((i) => sw(6 + i * 36, 30, "#c56b4a", 30, 40)).join(""),
        "Menos y distintas",
        sw(10, 20, "#c56b4a", 60, 60) + sw(75, 20, "#d99a6c", 30, 60) + sw(110, 20, "#8a4a52", 30, 60),
      ),
    ],
  },
};

// Cuando la última etapa no es el ejemplo a imitar, se fija cuál lo es.
SCENES["fot-iso"].art = scene();
SCENES["fot-histograma"].art = histogram(BELL);
SCENES["fot-composicion"].art = scene({ x: 107, horizon: 147 });

export const DEMOS_FOTO: Record<string, Demo> = Object.fromEntries(Object.entries(SCENES).map(([k, d]) => [k, { ...d, swap: true }]));
