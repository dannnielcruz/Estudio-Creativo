import type { Course, StepCtx } from "../types";
import { added, changed, J } from "../checks";
import { sunsetCanvas, withPicture, withSunset } from "../practice";
import { useTouch } from "../../touch/touchStore";
import { useRaw } from "../../rawImport";
import practicaDng from "../assets/practica.dng?url";
import { addLayer, newShapeFromDrag, type PathLayer, type RasterLayer, type StudioDocument } from "@estudio/document";

const P = (name: string, w = 1200, h = 800) => ({ name: `Práctica: ${name}`, width: w, height: h, background: "#ffffff" });
const paths = (d: StudioDocument) => d.layers.filter((l): l is PathLayer => l.kind === "path");
const rasters = (d: StudioDocument) => d.layers.filter((l): l is RasterLayer => l.kind === "raster");
const locals = (d: StudioDocument) => rasters(d).reduce((n, l) => n + (l.local?.length ?? 0), 0);
const meta = (d: StudioDocument) => rasters(d).map((l) => l.meta ?? {});
const motionAnims = (d: StudioDocument) => Object.values(d.timeline.comps.find((c) => c.id === d.timeline.activeComp)?.anims ?? {});
const keys = (d: StudioDocument) =>
  motionAnims(d).reduce((n, a) => n + Object.values(a.tracks).reduce((m, t) => m + (t?.length ?? 0), 0), 0);

const adjustments = (d: StudioDocument) => J(rasters(d).map((l) => l.adjustments ?? null));
/** Abre el diálogo de RAW con el archivo de práctica incluido en la app. */
const askPracticeRaw = async () => {
  const blob = await (await fetch(practicaDng)).blob();
  useRaw.getState().ask(new File([blob], "atardecer-practica.dng"));
};

const circles = (d: StudioDocument): StudioDocument => {
  let out = d;
  for (const [x, fill] of [
    [180, "#7c5cff"],
    [320, "#ff5c9a"],
  ] as const) {
    const l = newShapeFromDrag("ellipse", x, 160, x + 260, 420);
    out = addLayer(out, { ...l, fill } as never, null);
  }
  return out;
};
const twoPhotos = (d: StudioDocument) =>
  withPicture(withPicture(d, "Foto apagada", sunsetCanvas(d.width, d.height, true)), "Atardecer", sunsetCanvas(d.width, d.height));
const ball = (d: StudioDocument) => {
  const l = newShapeFromDrag("ellipse", 200, 260, 360, 420);
  return addLayer(d, { ...l, fill: "#7c5cff" } as never, null);
};

export const vectorAvanzado: Course = {
  id: "vector2",
  title: "Vector avanzado",
  space: "vector",
  level: "Intermedio",
  blurb: "Constructor de formas y símbolos: construye logos combinando piezas y reutilízalas.",
  lessons: [
    {
      id: "vec-constructor",
      title: "Constructor de formas",
      minutes: 6,
      space: "vector",
      goal: "Unir y borrar regiones de formas superpuestas arrastrando, sin operaciones booleanas una por una.",
      theory: [
        {
          title: "Construir restando y sumando",
          body: [
            "Muchos logos nacen de círculos y rectángulos superpuestos. El Constructor de formas deja arrastrar por las zonas que quieres unir, o borrar las que sobran.",
            "Trabaja con dos o más formas seleccionadas: las regiones que se cruzan se vuelven piezas independientes.",
          ],
          tip: "Arrastrar une; Alt + clic o arrastrar borra la región.",
        },
      ],
      project: P("constructor", 900, 600),
      setup: circles,
      steps: [
        {
          id: "all",
          say: "Selecciona las dos formas (Ctrl/⌘ A con la Selección).",
          hint: "Elige la Selección (V) y pulsa Ctrl/⌘ A.",
          sayTouch: "Selecciona las dos formas arrastrando un recuadro.",
          touch: "Con la Selección, arrastra desde un espacio vacío hasta cubrirlas.",
          target: '[data-tool="move"]',
          manual: true,
          done: () => false,
        },
        {
          id: "tool",
          say: "Elige el Constructor de formas (Mayús+M).",
          hint: "Pulsa Mayús+M, o con Formas activa elige «Constructor» en la barra de opciones.",
          sayTouch: "Elige el Constructor de formas: toca Formas y luego «Constructor».",
          touch: "Toca Formas y en la barra de opciones «Constructor».",
          target: '[data-testid="mode-builder"] | [data-family="shapes"]',
          done: (c) => c.tool === "builder",
        },
        {
          id: "unite",
          say: "Arrastra cruzando las dos formas para unirlas.",
          hint: "Empieza dentro de un círculo y termina dentro del otro.",
          done: (c) =>
            paths(c.doc).length < paths(c.base).length ||
            J(paths(c.doc).map((p) => p.subpaths)) !== J(paths(c.base).map((p) => p.subpaths)),
        },
      ],
      recap: ["El constructor une regiones al arrastrar.", "Con Alt borras regiones."],
    },
    {
      id: "vec-simbolos",
      title: "Símbolos: diseña una vez",
      minutes: 5,
      space: "vector",
      goal: "Convertir un dibujo en símbolo y repetirlo, actualizando todas las copias a la vez.",
      theory: [
        {
          title: "Instancias conectadas",
          body: [
            "Un símbolo es un dibujo maestro. Sus instancias se actualizan cuando pulsas «Actualizar símbolo»: ideal para íconos repetidos, estrellas o sellos.",
          ],
        },
      ],
      project: P("símbolos", 900, 600),
      setup: ball,
      steps: [
        {
          id: "sel",
          say: "Haz clic en el círculo para seleccionarlo.",
          hint: "Con la Selección (V), haz clic en la forma.",
          sayTouch: "Toca el círculo para seleccionarlo.",
          touch: "Con la Selección, toca la forma.",
          manual: true,
          done: () => false,
        },
        {
          id: "make",
          say: "En «Símbolos», ponle nombre y crea el símbolo.",
          hint: "Panel derecho → «Símbolos» → escribe un nombre → botón de crear.",
          via: "right",
          touch: "Abre el panel derecho → «Símbolos».",
          target: '[data-act="make-symbol"]',
          done: (c) => (c.doc.symbols?.length ?? 0) > (c.base.symbols?.length ?? 0),
        },
        {
          id: "copy",
          say: "Inserta otra instancia del símbolo (o duplica la que tienes).",
          hint: "En «Símbolos», pulsa el botón + («Insertar una instancia») junto al nombre.",
          via: "right",
          touch: "Panel derecho → «Símbolos» → toca el + junto al nombre.",
          done: added("path"),
        },
      ],
      recap: ["Un símbolo tiene muchas instancias.", "Actualizas todas a la vez."],
    },
  ],
};

export const revelado2: Course = {
  id: "revelado2",
  title: "Revelado avanzado",
  space: "revelado",
  level: "Intermedio",
  blurb: "Catálogo para elegir las mejores fotos y ajustes locales para corregir solo una zona.",
  lessons: [
    {
      id: "rev-catalogo",
      title: "Catálogo: elegir y puntuar",
      minutes: 5,
      space: "revelado",
      goal: "Valorar fotos con estrellas y marcas para quedarte con las buenas.",
      theory: [
        {
          title: "Primero elegir, luego editar",
          body: [
            "Un flujo profesional empieza descartando: marca las buenas, rechaza las malas y puntúa. Así solo editas lo que vale la pena.",
            "Las estrellas, marcas y etiquetas viajan dentro del proyecto y sirven para filtrar.",
          ],
          tip: "Atajos: 1 a 5 estrellas, P elegida, X rechazada.",
        },
      ],
      project: P("catálogo"),
      setup: twoPhotos,
      steps: [
        {
          id: "stars",
          say: "Pon cinco estrellas a la foto activa.",
          hint: "Panel derecho → «Catálogo» → la quinta estrella (o tecla 5).",
          via: "right",
          touch: "Abre el panel derecho → «Catálogo» y toca la quinta estrella.",
          target: '[data-testid="catalog-panel"]',
          done: (c) => meta(c.doc).some((m) => (m.rating ?? 0) >= 5),
        },
        {
          id: "pick",
          say: "Marca la foto como elegida.",
          hint: "Botón «Elegida» del Catálogo, o tecla P.",
          via: "right",
          touch: "En «Catálogo», toca «Elegida».",
          done: (c) => meta(c.doc).some((m) => m.flag === "pick"),
        },
        {
          id: "tag",
          say: "Añade una palabra clave, por ejemplo «mar».",
          hint: "Campo «Palabra clave» del Catálogo y botón «Añadir».",
          via: "right",
          touch: "Escribe en «Palabra clave» y toca «Añadir».",
          done: (c) => J(meta(c.doc).map((m) => m.tags ?? [])) !== J(meta(c.base).map((m) => m.tags ?? [])),
        },
      ],
      recap: ["Primero se elige, después se edita.", "Estrellas, marcas y palabras clave permiten filtrar."],
    },
    {
      id: "rev-raw",
      title: "Abrir una foto RAW",
      minutes: 5,
      space: "revelado",
      goal: "Abrir un archivo de cámara y recuperar una foto oscura.",
      theory: [
        {
          title: "Qué tiene de especial un RAW",
          body: [
            "Un RAW guarda lo que midió el sensor, sin procesar. Tiene más margen que un JPG para aclarar sombras, recuperar luces y cambiar el balance de blancos.",
            "Al abrirlo eliges el balance de blancos, el tamaño y la corrección de lente. El archivo original no se modifica.",
          ],
        },
      ],
      project: P("RAW"),
      after: askPracticeRaw,
      steps: [
        {
          id: "open",
          say: "En la ventana «Abrir foto RAW», revisa las opciones y pulsa «Abrir».",
          hint: "Si cerraste la ventana, sal de la lección y pulsa «Repetir».",
          done: (c) => rasters(c.doc).length > rasters(c.base).length,
        },
        {
          id: "exp",
          say: "La foto está oscura: sube la «Exposición».",
          hint: "Panel derecho → «Luz» → «Exposición» hacia la derecha.",
          via: "right",
          touch: "Panel derecho → «Luz» → «Exposición».",
          done: (c) => adjustments(c.doc) !== adjustments(c.base),
        },
        {
          id: "sh",
          say: "Ajusta «Sombras» o «Luces altas» para recuperar detalle.",
          hint: "En «Luz», sube Sombras o baja Luces altas.",
          via: "right",
          touch: "Panel derecho → «Luz» → «Sombras».",
          done: (c) => adjustments(c.doc) !== adjustments(c.base),
        },
      ],
      recap: ["El RAW da más margen que un JPG.", "Primero la exposición, después sombras y luces."],
    },
    {
      id: "rev-locales",
      title: "Ajustes locales",
      minutes: 6,
      space: "revelado",
      goal: "Corregir solo una parte de la foto, como el cielo, sin tocar el resto.",
      theory: [
        {
          title: "Editar por zonas",
          body: [
            "Un ajuste local se limita a un pincel, un degradado o un círculo. Con un degradado desde arriba puedes oscurecer el cielo sin cambiar el agua.",
          ],
        },
      ],
      project: P("locales"),
      setup: withSunset("Atardecer", true),
      steps: [
        {
          id: "add",
          say: "En «Ajustes locales», crea un degradado.",
          hint: "Panel derecho → «Ajustes locales» → botón de degradado.",
          via: "right",
          touch: "Panel derecho → «Ajustes locales» → degradado.",
          done: (c) => locals(c.doc) > locals(c.base),
        },
        {
          id: "exp",
          say: "Baja la exposición del ajuste local.",
          hint: "Con el ajuste local elegido, mueve «Exposición» a la izquierda.",
          via: "right",
          touch: "Mueve «Exposición» del ajuste local.",
          done: (c) => J(rasters(c.doc).map((l) => l.local)) !== J(rasters(c.base).map((l) => l.local)),
        },
        {
          id: "cmp",
          say: "Mira el «Antes» para comprobar el efecto.",
          hint: "Botón «Antes» en la barra de arriba.",
          done: () => false,
          manual: true,
        },
      ],
      recap: ["Los ajustes locales solo actúan en su zona.", "Degradado, círculo o pincel según la forma."],
    },
  ],
};

export const documento: Course = {
  id: "documento",
  title: "Documentos de varias páginas",
  space: "contenido",
  level: "Intermedio",
  blurb: "Folletos y presentaciones con varias páginas en el mismo proyecto.",
  lessons: [
    {
      id: "doc-paginas",
      title: "Páginas de un folleto",
      minutes: 5,
      space: "contenido",
      goal: "Crear, duplicar y ordenar páginas.",
      theory: [
        {
          title: "Un documento, varias páginas",
          body: [
            "Las páginas comparten tamaño y estilo. Empieza con una portada, repite la estructura en las interiores y cierra con contacto.",
          ],
        },
      ],
      project: P("folleto", 794, 1123),
      steps: [
        {
          id: "tab",
          say: "Elige «Documento» en el selector de arriba.",
          hint: "Junto a «Crear», arriba del lienzo: Redes sociales, Íconos o Documento.",
          done: () => false,
          manual: true,
        },
        {
          id: "add",
          say: "Añade una página nueva.",
          hint: "Botón de nueva página.",
          target: '[data-testid="page-add"] | [data-testid="content-kind"]',
          done: (c) => c.doc.artboards.length > c.base.artboards.length,
        },
        {
          id: "dup",
          say: "Duplica una página.",
          hint: "Botón de duplicar página.",
          target: '[data-testid="page-copy"] | [data-testid="content-kind"]',
          done: (c) => c.doc.artboards.length > c.base.artboards.length,
        },
      ],
      recap: ["Las páginas comparten formato.", "Duplicar mantiene el estilo."],
    },
  ],
};

export const motion2: Course = {
  id: "motion2",
  title: "Animación avanzada",
  space: "motion",
  level: "Intermedio",
  blurb: "Animaciones prediseñadas y oscilación para dar vida sin poner cada fotograma.",
  lessons: [
    {
      id: "motion-presets",
      title: "Animaciones prediseñadas",
      minutes: 5,
      space: "motion",
      goal: "Aplicar una animación lista y entender qué fotogramas genera.",
      theory: [
        {
          title: "Acelera con presets",
          body: [
            "Las animaciones prediseñadas crean fotogramas clave normales: puedes moverlos y suavizarlos como cualquier otro.",
            "Úsalas con moderación: una entrada clara vale más que cinco efectos.",
          ],
        },
      ],
      project: P("presets", 1280, 720),
      setup: ball,
      steps: [
        {
          id: "sel",
          say: "Selecciona el círculo.",
          hint: "Haz clic sobre él en la vista.",
          touch: "Toca el círculo en la vista.",
          done: () => false,
          manual: true,
        },
        {
          id: "preset",
          say: "Aplica una animación prediseñada.",
          hint: "Panel derecho → «Animaciones prediseñadas».",
          via: "right",
          touch: "Panel derecho → «Animaciones prediseñadas».",
          done: (c) => keys(c.doc) > keys(c.base),
        },
        {
          id: "play",
          say: "Reprodúcela y ajusta el momento de un fotograma.",
          hint: "Arrastra un rombo en la línea de tiempo.",
          done: (c) => J(motionAnims(c.doc).map((a) => a.tracks)) !== J(motionAnims(c.base).map((a) => a.tracks)),
        },
      ],
      recap: ["Los presets crean fotogramas editables.", "Menos efectos, más claridad."],
    },
  ],
};

export const tableta: Course = {
  id: "tableta",
  title: "Tablet y S Pen",
  space: "foto",
  level: "Principiante",
  blurb: "Gestos, lápiz y controles táctiles para trabajar sin teclado.",
  lessons: [
    {
      id: "tablet-gestos",
      title: "Gestos y S Pen",
      minutes: 5,
      space: "foto",
      goal: "Pintar con el lápiz, deshacer con dos dedos y decidir qué hace un dedo.",
      theory: [
        {
          title: "Dedos para moverte, lápiz para crear",
          body: [
            "Dos dedos desplazan, amplían y giran el lienzo. Un toque rápido con dos dedos deshace; con tres, rehace. Mantener pulsado abre el menú de acciones.",
            "El botón «Mover / Herramienta» de arriba decide si un solo dedo mueve la vista o usa la herramienta. En escritorio puedes practicar con el ratón.",
          ],
          tip: "Con S Pen, el botón lateral mueve la vista y la punta trasera borra.",
        },
      ],
      project: P("gestos"),
      setup: withSunset(),
      steps: [
        {
          id: "brush",
          say: "Elige el Pincel y traza una línea sobre la foto.",
          hint: "Barra izquierda → Pincel; dibuja con el lápiz o el ratón.",
          target: '[data-tool="brush"]',
          done: (c) => c.tool === "brush" && changed((n, w) => n.kind === "raster" && w.kind === "raster" && n.assetId !== w.assetId)(c),
        },
        {
          id: "undo",
          say: "Deshaz el trazo con un toque rápido de dos dedos (o la flecha).",
          hint: "Flecha de deshacer en la barra superior, o Ctrl/⌘ Z.",
          done: (c: StepCtx) => c.app.histIndex < c.app.histLabels.length - 1,
        },
        {
          id: "finger",
          say: "Cambia lo que hace un dedo con el botón «Mover / Herramienta».",
          hint: "Está arriba a la derecha, en tablets y pantallas táctiles. Sin pantalla táctil, pulsa «Ya lo hice».",
          target: '[data-testid="finger-mode"]',
          done: () => useTouch.getState().fingerMode === "pan",
        },
      ],
      recap: ["Dos dedos mueven, amplían y giran.", "Toque de dos dedos deshace.", "El botón de dedo evita trazos sin querer."],
    },
  ],
};
