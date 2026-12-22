import type { Course } from "../types";
import { added, changed, J } from "../checks";
import { useVector } from "../../vectorStore";
import { addLayer, newShapeFromDrag, type StudioDocument } from "@estudio/document";

const P = (name: string) => ({ name: `Práctica: ${name}`, width: 900, height: 600, background: "#ffffff" });
const shapes = (d: StudioDocument): StudioDocument => {
  let out = d;
  [
    ["rect", 100, 120, 260, 280, "#ef4444"],
    ["ellipse", 340, 180, 520, 360, "#3b82f6"],
    ["rect", 560, 80, 760, 260, "#22c55e"],
  ].forEach(([k, x0, y0, x1, y1, fill]) => {
    const l = newShapeFromDrag(k as "rect" | "ellipse", x0 as number, y0 as number, x1 as number, y1 as number);
    out = addLayer(out, { ...l, fill: fill as string } as never, null);
  });
  return out;
};

export const vector: Course = {
  id: "vector",
  title: "Dibujar con vectores",
  space: "vector",
  level: "Principiante",
  blurb: "Formas, pluma, nodos y alineación para crear logos e íconos que escalan sin perder calidad.",
  lessons: [
    {
      id: "vec-formas",
      title: "Formas y color",
      minutes: 5,
      space: "vector",
      goal: "Construir figuras simples y darles relleno y contorno: el abecedario de cualquier logo.",
      theory: [
        {
          title: "Por qué vectores",
          body: [
            "Una imagen de píxeles se pixela al ampliarla. Un vector guarda fórmulas (puntos y curvas), así que un logo se ve perfecto en una tarjeta o en una valla publicitaria.",
            "Casi todo logo es combinación de formas básicas: círculos, rectángulos, triángulos. Dominar las formas y el color es el 80 % del trabajo.",
          ],
          tip: "Limita tu paleta a 2 o 3 colores: se ve más profesional.",
        },
      ],
      project: P("formas"),
      steps: [
        {
          id: "rect",
          touch: "Toca Formas y arrastra sobre el lienzo.",
          say: "Elige Formas (U) y dibuja un rectángulo.",
          hint: "Pulsa U, elige rectángulo en la barra de opciones y arrastra sobre el lienzo.",
          target: '[data-tool="shape"]',
          done: added("path"),
        },
        {
          id: "two",
          target: '[data-shape="ellipse"]',
          touch: "En la barra de opciones toca «Elipse» y arrastra de nuevo.",
          say: "Dibuja una segunda forma, por ejemplo una elipse.",
          hint: "En la barra de opciones cambia el tipo de forma a elipse y arrastra de nuevo.",
          done: (c) => c.doc.layers.length >= 2,
        },
        {
          id: "fill",
          touch: "Abre el panel derecho → «Apariencia» → color de «Relleno».",
          via: "right",
          say: "Cambia el color de relleno de una forma en el panel derecho.",
          hint: "Selecciona la forma y en «Apariencia» → «Relleno» toca el cuadro de color.",
          done: changed((n, w) => n.kind === "path" && w.kind === "path" && J(n.fill) !== J(w.fill)),
        },
        {
          id: "stroke",
          touch: "Panel derecho → «Borde» → «Sólido» y sube el grosor.",
          via: "right",
          say: "Dale un borde más grueso.",
          hint: "En «Apariencia» → «Borde» elige «Sólido» y sube el grosor.",
          done: changed((n, w) => n.kind === "path" && w.kind === "path" && n.strokeWidth > w.strokeWidth),
        },
      ],
      recap: ["Las formas se dibujan arrastrando.", "Relleno y trazo se editan sin perder calidad.", "Pocos colores = logo más limpio."],
    },
    {
      id: "vec-pluma",
      title: "Pluma y nodos",
      minutes: 7,
      space: "vector",
      goal: "Dibujar formas propias punto a punto y ajustarlas moviendo nodos.",
      theory: [
        {
          title: "Puntos que forman curvas",
          body: [
            "La Pluma crea nodos con cada clic. Entre nodos, el trazado va recto; si arrastras al hacer clic, aparece una manija que curva la línea.",
            "Menos nodos = curvas más suaves. Después puedes mover cada nodo con la Selección directa (A).",
          ],
          tip: "Para cerrar la figura, haz clic sobre el primer nodo.",
        },
      ],
      project: P("pluma"),
      steps: [
        {
          id: "pen",
          touch: "Toca la Pluma en la barra izquierda.",
          say: "Elige la Pluma (P).",
          hint: "Pulsa P o haz clic en la Pluma de la barra de herramientas.",
          target: '[data-tool="pen"]',
          done: (c) => c.tool === "pen",
        },
        {
          id: "tri",
          touch: "Toca tres puntos y vuelve a tocar el primero para cerrar.",
          say: "Dibuja un triángulo: haz tres clics y cierra sobre el primer punto.",
          hint: "Clic, clic, clic y de nuevo clic sobre el primer nodo para cerrar.",
          done: (c) =>
            c.doc.layers.some(
              (l) => l.kind === "path" && l.subpaths.some((s) => s.nodes.length >= 3) && !c.base.layers.some((b) => b.id === l.id),
            ),
        },
        {
          id: "direct",
          touch: "Es la segunda herramienta de la barra izquierda.",
          sayTouch: "Cambia a Selección directa.",
          say: "Cambia a Selección directa (A).",
          hint: "Pulsa A.",
          target: '[data-tool="direct"]',
          done: (c) => c.tool === "direct",
        },
        {
          id: "move",
          touch: "Con la Selección directa, toca la forma y arrastra uno de sus nodos.",
          say: "Arrastra un nodo del triángulo para deformarlo.",
          hint: "Con A activo, haz clic en la forma para ver sus nodos y arrastra uno.",
          done: changed((n, w) => n.kind === "path" && w.kind === "path" && J(n.subpaths) !== J(w.subpaths)),
        },
      ],
      recap: ["La pluma crea nodos clic a clic.", "Cerrar el trazado crea una figura rellenable.", "La selección directa edita nodos."],
    },
    {
      id: "vec-alinear",
      title: "Alinear y agrupar",
      minutes: 5,
      space: "vector",
      goal: "Ordenar varias formas con precisión y moverlas como una sola pieza.",
      theory: [
        {
          title: "El orden se nota",
          body: [
            "Un diseño ordenado parece profesional. Alinear bordes o centros y repartir el espacio igual entre piezas es lo que separa un borrador de un trabajo terminado.",
            "Agrupar convierte varias formas en una pieza que mueves o escalas junta, sin perder sus partes.",
          ],
        },
      ],
      project: P("alinear"),
      setup: shapes,
      steps: [
        {
          id: "all",
          touch: "Con la Selección, arrastra desde un espacio vacío hasta cubrir las tres. También ☰ → Seleccionar → Todo.",
          sayTouch: "Selecciona las tres formas arrastrando un recuadro que las rodee.",
          say: "Selecciona las tres formas (Ctrl/⌘ A con la herramienta Selección).",
          hint: "Elige la Selección (V) y pulsa Ctrl/⌘ A.",
          done: () => useVector.getState().sel.length >= 3,
        },
        {
          id: "align",
          touch: "Toca ☰ → «Alinear» → «Centro vertical».",
          via: "menu",
          say: "Alinéalas por el centro vertical con los botones de alinear.",
          hint: "En el panel derecho, «Transformar y alinear», o en el menú Alinear elige «Centro vertical».",
          done: changed((n, w) => (n.y !== w.y || n.x !== w.x) && n.kind === "path"),
        },
        {
          id: "group",
          touch: "Con las tres elegidas, toca «Agrupar» en la barra flotante.",
          sayTouch: "Agrúpalas con el botón «Agrupar» que aparece sobre el lienzo.",
          say: "Agrúpalas con el botón Agrupar (Ctrl/⌘ G).",
          hint: "Con las tres seleccionadas, pulsa Ctrl/⌘ G o el menú Objeto → Agrupar.",
          target: '[data-act="group"]',
          done: (c) => c.doc.layers.filter((l) => l.groupId).length >= 2,
        },
      ],
      recap: ["Alinear da orden visual.", "Agrupar mueve varias piezas como una."],
    },
    {
      id: "vec-texto",
      title: "Texto sobre un trazado",
      minutes: 5,
      space: "vector",
      goal: "Poner texto en tu logo y hacer que siga una curva.",
      theory: [
        {
          title: "Texto como forma",
          body: [
            "En un logo, el texto es parte del dibujo. Texto curvado sobre un círculo es el clásico de los sellos y etiquetas.",
            "Elige una tipografía y úsala con moderación: dos como máximo en todo el diseño.",
          ],
        },
      ],
      project: P("texto"),
      steps: [
        {
          id: "circle",
          touch: "Toca Formas, elige «Elipse» arriba y arrastra.",
          sayTouch: "Dibuja una elipse con la herramienta Formas.",
          target: '[data-tool="shape"]',
          say: "Dibuja un círculo con la herramienta Formas (U, elipse).",
          hint: "Pulsa U, elige Elipse en la barra de opciones y arrastra con Mayús para un círculo perfecto.",
          done: added("path"),
        },
        {
          id: "text",
          touch: "Toca Texto, toca el lienzo y escribe.",
          say: "Escribe un texto con la herramienta Texto (T).",
          hint: "Pulsa T, haz clic y escribe.",
          target: '[data-tool="text"]',
          done: added("text"),
        },
        {
          id: "path",
          touch: "Elige el texto, abre el panel derecho y usa «Texto sobre trazado».",
          via: "right",
          say: "En el panel del texto, elige el círculo como «Texto sobre trazado».",
          why: "El texto seguirá la curva.",
          hint: "Selecciona el texto y usa el desplegable «Texto sobre trazado».",
          done: changed((n, w) => n.kind === "text" && !!(n as { pathId?: string }).pathId && !(w as { pathId?: string }).pathId),
        },
      ],
      recap: ["El texto puede seguir cualquier trazado.", "Usa pocas tipografías."],
    },
  ],
};
