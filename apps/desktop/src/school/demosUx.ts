import type { Demo } from "./demos";
import { mk, sw, tx } from "./demoKit";

/** Demostraciones de UX, portafolio y creatividad: esquemas dibujados (320×220). */

const INK = "#3b3b46",
  SOFT = "#c9c9d4",
  ACC = "#7c5cff";
const box = (x: number, y: number, w: number, h: number) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="none" stroke="currentColor" stroke-width="2"/>`;
const arrow = (x1: number, y: number, x2: number) =>
  `<path d="M${x1} ${y}H${x2}m-7 -5l7 5l-7 5" fill="none" stroke="currentColor" stroke-width="2.5"/>`;
/** Pantalla de teléfono con bloques [y, alto, color, x?, ancho?]. */
const phone = (x: number, blocks: [number, number, string, number?, number?][], w = 80) =>
  box(x, 20, w, 170) + blocks.map(([y, h, c, dx = 8, bw = w - 16]) => sw(x + dx, y, c, bw, h)).join("");
const note = (x: number, y: number, c: string, s: string) => sw(x, y, c, 70, 46) + tx(x + 8, y + 28, s, 12, 'style="fill:#222"');
const st = (s: string, art: string) => ({ t: s, d: [], art });
const mini = (inner: string) => `<svg width="150" height="100" viewBox="0 0 320 220">${inner}</svg>`;
const Y = "#ffe08a",
  P = "#f4b6c2",
  G = "#b9e4c9";

const RAW: Record<string, Demo> = {
  "ux-usuario": {
    stages: [
      st("¿Quién? Una persona concreta.", note(30, 80, Y, "Quién")),
      st("¿Qué necesita?", note(30, 80, Y, "Quién") + arrow(104, 103, 120) + note(125, 80, P, "Necesita")),
      st(
        "¿Por qué? Ahí está el problema de verdad.",
        note(30, 80, Y, "Quién") + arrow(104, 103, 120) + note(125, 80, P, "Necesita") + arrow(199, 103, 215) + note(220, 80, G, "Porque"),
      ),
    ],
    mistakes: [
      mk(
        "Empezar por la solución",
        mini(tx(60, 120, "«Haré una app»", 26)),
        "Empezar por el problema",
        mini(tx(30, 120, "«Le cuesta agendar»", 26)),
      ),
    ],
  },
  "ux-flujo": {
    stages: [
      st(
        "Entrada.",
        phone(10, [
          [40, 40, SOFT],
          [150, 24, ACC],
        ]),
      ),
      st(
        "Elegir.",
        phone(10, [
          [40, 40, SOFT],
          [150, 24, ACC],
        ]) +
          arrow(93, 105, 115) +
          phone(120, [
            [40, 24, SOFT],
            [72, 24, SOFT],
            [104, 24, SOFT],
            [150, 24, ACC],
          ]),
      ),
      st(
        "Confirmar: la meta.",
        phone(10, [
          [40, 40, SOFT],
          [150, 24, ACC],
        ]) +
          arrow(93, 105, 115) +
          phone(120, [
            [40, 24, SOFT],
            [72, 24, SOFT],
            [104, 24, SOFT],
            [150, 24, ACC],
          ]) +
          arrow(203, 105, 225) +
          phone(230, [[70, 60, G]]),
      ),
    ],
    mistakes: [
      mk(
        "Registro obligatorio antes de ver nada",
        mini(
          phone(
            40,
            [
              [50, 20, SOFT],
              [80, 20, SOFT],
              [110, 20, SOFT],
              [140, 20, SOFT],
            ],
            100,
          ),
        ),
        "Deja explorar primero",
        mini(
          phone(
            40,
            [
              [40, 60, SOFT],
              [150, 24, ACC],
            ],
            100,
          ),
        ),
      ),
    ],
  },
  "ux-tipos": {
    stages: [
      st(
        "Landing: un mensaje y una acción.",
        phone(120, [
          [30, 60, SOFT],
          [100, 12, INK],
          [150, 26, ACC],
        ]),
      ),
      st(
        "Tienda: muchas cosas para comparar.",
        phone(120, [
          [30, 18, SOFT],
          [56, 40, SOFT, 8, 28],
          [56, 40, SOFT, 44, 28],
          [104, 40, SOFT, 8, 28],
          [104, 40, SOFT, 44, 28],
          [156, 22, ACC],
        ]),
      ),
      st(
        "Blog: leer con calma.",
        phone(120, [
          [30, 50, SOFT],
          [90, 10, INK],
          [108, 6, SOFT],
          [120, 6, SOFT],
          [132, 6, SOFT],
          [144, 6, SOFT],
        ]),
      ),
      st(
        "Panel: datos y tareas.",
        box(20, 30, 280, 160) +
          sw(30, 40, INK, 50, 140) +
          sw(90, 40, SOFT, 62, 40) +
          sw(160, 40, SOFT, 62, 40) +
          sw(230, 40, SOFT, 62, 40) +
          sw(90, 90, ACC, 202, 90),
      ),
    ],
    mistakes: [
      mk(
        "Landing con diez botones distintos",
        mini(
          phone(100, [
            [40, 18, ACC, 8, 28],
            [40, 18, "#e8503a", 44, 28],
            [70, 18, "#2a9d8f"],
            [100, 18, ACC],
            [130, 18, "#f4a261"],
          ]),
        ),
        "Una acción principal",
        mini(
          phone(100, [
            [40, 60, SOFT],
            [140, 28, ACC],
          ]),
        ),
      ),
    ],
  },
  "ux-jerarquia": {
    stages: [
      st(
        "Retícula: márgenes y columnas.",
        box(40, 20, 240, 180) +
          [0, 1, 2].map((i) => `<rect x="${56 + i * 72}" y="30" width="64" height="160" fill="${ACC}" opacity=".14"/>`).join(""),
      ),
      st("Titular: lo primero que se lee.", box(40, 20, 240, 180) + sw(56, 40, INK, 190, 24)),
      st(
        "Texto: menor y alineado.",
        box(40, 20, 240, 180) + sw(56, 40, INK, 190, 24) + sw(56, 78, SOFT, 208, 8) + sw(56, 94, SOFT, 180, 8),
      ),
      st(
        "Acción: color que destaca.",
        box(40, 20, 240, 180) + sw(56, 40, INK, 190, 24) + sw(56, 78, SOFT, 208, 8) + sw(56, 94, SOFT, 180, 8) + sw(56, 130, ACC, 100, 34),
      ),
    ],
    mistakes: [
      mk(
        "Cada cosa en un sitio",
        mini(sw(30, 20, INK, 150, 24) + sw(110, 80, SOFT, 190, 10) + sw(60, 130, ACC, 90, 34)),
        "Alineado",
        mini(sw(40, 20, INK, 190, 24) + sw(40, 80, SOFT, 210, 10) + sw(40, 130, ACC, 100, 34)),
      ),
    ],
  },
  "ux-acceso": {
    stages: [
      st("Contraste bajo: cuesta leer.", sw(60, 80, "#d4d4dc", 200, 60) + tx(115, 117, "Continuar", 22, 'style="fill:#b4b4bc"')),
      st("Contraste suficiente.", sw(60, 80, "#4b32c3", 200, 60) + tx(115, 117, "Continuar", 22, 'style="fill:#fff"')),
      st(
        "Zona de toque amplia: al menos 44 de alto.",
        sw(60, 80, "#4b32c3", 200, 60) +
          tx(115, 117, "Continuar", 22, 'style="fill:#fff"') +
          `<path d="M280 80v60m-6 -60h12m-12 60h12" stroke="currentColor" stroke-width="2.5" fill="none"/>`,
      ),
    ],
    mistakes: [
      mk(
        "El error solo en rojo",
        mini(box(40, 80, 240, 50).replace("currentColor", "#e8503a")),
        "Color, icono y texto",
        mini(box(40, 60, 240, 50).replace("currentColor", "#e8503a") + tx(40, 150, "⚠ Falta el correo", 26)),
      ),
    ],
  },
  "port-caso": {
    stages: [
      st("Problema.", note(20, 85, P, "Problema")),
      st("Proceso: bocetos, pruebas y descartes.", note(20, 85, P, "Problema") + arrow(94, 108, 118) + note(124, 85, Y, "Proceso")),
      st(
        "Resultado y lo que aprendiste.",
        note(20, 85, P, "Problema") +
          arrow(94, 108, 118) +
          note(124, 85, Y, "Proceso") +
          arrow(198, 108, 222) +
          note(228, 85, G, "Resultado"),
      ),
    ],
    mistakes: [
      mk(
        "Solo capturas bonitas",
        mini(sw(20, 40, SOFT, 80, 130) + sw(120, 40, SOFT, 80, 130) + sw(220, 40, SOFT, 80, 130)),
        "Capturas con decisiones",
        mini(sw(20, 40, SOFT, 120, 130) + sw(160, 60, INK, 130, 14) + sw(160, 90, SOFT, 140, 10) + sw(160, 110, SOFT, 120, 10)),
      ),
    ],
  },
  "port-orden": {
    stages: [
      st(
        "Portada: quién eres y qué haces.",
        phone(20, [
          [40, 60, ACC],
          [110, 12, INK],
        ]),
      ),
      st(
        "De 3 a 5 casos.",
        phone(20, [
          [40, 60, ACC],
          [110, 12, INK],
        ]) +
          phone(120, [
            [30, 46, SOFT],
            [82, 46, SOFT],
            [134, 46, SOFT],
          ]),
      ),
      st(
        "Sobre ti y contacto, fáciles de hallar.",
        phone(20, [
          [40, 60, ACC],
          [110, 12, INK],
        ]) +
          phone(120, [
            [30, 46, SOFT],
            [82, 46, SOFT],
            [134, 46, SOFT],
          ]) +
          phone(220, [
            [50, 50, SOFT],
            [150, 26, ACC],
          ]),
      ),
    ],
    mistakes: [
      mk(
        "Veinte proyectos sin orden",
        mini(Array.from({ length: 20 }, (_, i) => sw(10 + (i % 5) * 60, 10 + Math.floor(i / 5) * 52, SOFT, 50, 42)).join("")),
        "Pocos y bien contados",
        mini(sw(10, 40, ACC, 90, 130) + sw(115, 40, SOFT, 90, 130) + sw(220, 40, SOFT, 90, 130)),
      ),
    ],
  },
  "crea-ideas": {
    stages: [
      st("Una idea.", note(20, 30, Y, "1")),
      st(
        "Diez: salen las obvias.",
        [0, 1, 2, 3, 4, 5, 6, 7].map((i) => note(20 + (i % 4) * 74, 30 + Math.floor(i / 4) * 54, Y, String(i + 1))).join(""),
      ),
      st(
        "Treinta: aparecen las raras.",
        [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
          .map((i) => note(20 + (i % 4) * 74, 30 + Math.floor(i / 4) * 54, i > 7 ? P : Y, String(i + 19)))
          .join(""),
      ),
    ],
    mistakes: [
      mk(
        "Pulir la primera idea",
        mini(note(125, 85, Y, "1")),
        "Generar y luego elegir",
        mini([0, 1, 2, 3].map((i) => note(20 + i * 74, 85, i === 2 ? G : Y, String(i + 1))).join("")),
      ),
    ],
  },
  "crea-scamper": {
    stages: [
      st("Un punto de partida.", sw(130, 80, ACC, 60, 60)),
      st("Modificar: cambia la escala.", sw(80, 50, ACC, 120, 120) + sw(210, 130, ACC, 30, 30)),
      st("Combinar: súmale otra forma.", sw(100, 60, ACC, 100, 100) + `<circle cx="200" cy="140" r="45" fill="#ffb347"/>`),
      st("Eliminar: quédate con lo esencial.", `<circle cx="160" cy="110" r="55" fill="#ffb347"/>`),
    ],
    mistakes: [
      mk(
        "Sin límites: todo cabe",
        mini(["#e63946", "#f4a261", "#2a9d8f", "#457b9d", "#8338ec"].map((c, i) => sw(20 + i * 56, 60, c, 50, 100)).join("")),
        "Dos colores, una forma",
        mini(sw(40, 60, ACC, 100, 100) + sw(170, 60, "#ffb347", 100, 100)),
      ),
    ],
  },
  "crea-proyecto": {
    stages: [
      st("Brief: objetivo, público y mensaje.", note(125, 85, P, "Brief")),
      st(
        "Referencias y bocetos.",
        note(20, 85, P, "Brief") +
          arrow(94, 108, 118) +
          [0, 1, 2, 3].map((i) => sw(124 + (i % 2) * 44, 66 + Math.floor(i / 2) * 44, SOFT, 40, 40)).join(""),
      ),
      st(
        "Piezas con un mismo estilo.",
        sw(20, 40, ACC, 80, 130) + sw(115, 40, ACC, 80, 80) + sw(115, 130, "#ffb347", 80, 40) + sw(210, 40, ACC, 90, 130),
      ),
    ],
    mistakes: [
      mk(
        "Cada pieza con otro estilo",
        mini(sw(20, 40, "#e63946", 80, 130) + sw(120, 40, "#2a9d8f", 80, 130) + sw(220, 40, "#8338ec", 80, 130)),
        "Una familia",
        mini(sw(20, 40, ACC, 80, 130) + sw(120, 40, ACC, 80, 130) + sw(220, 40, "#ffb347", 80, 130)),
      ),
    ],
  },
};

export const DEMOS_UX: Record<string, Demo> = Object.fromEntries(Object.entries(RAW).map(([k, d]) => [k, { ...d, swap: true }]));
