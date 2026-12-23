import type { Course, StepCtx } from "../types";
import { added, J } from "../checks";
import { addAsset, addLayer, newAsset, newRasterLayer, newShapeLayer, newTextLayer, type StudioDocument } from "@estudio/document";
import { createCanvas } from "../../render";

const clips = (d: StudioDocument) => d.timeline.tracks.flatMap((t) => t.clips);
const keys = (d: StudioDocument) => d.timeline.comps.find((c) => c.id === d.timeline.activeComp)?.anims ?? {};
const keyCount = (d: StudioDocument) =>
  Object.values(keys(d)).reduce((n, a) => n + Object.values(a.tracks).reduce((m, t) => m + (t?.length ?? 0), 0), 0);
const P = (name: string, w = 1280, h = 720) => ({ name: `Práctica: ${name}`, width: w, height: h, background: "#ffffff" });

/** Disco rojo sobre blanco: logotipo simple para vectorizar. */
const logoPicture = (d: StudioDocument): StudioDocument => {
  const c = createCanvas(300, 300);
  const x = c.getContext("2d")!;
  x.fillStyle = "#fff";
  x.fillRect(0, 0, 300, 300);
  x.fillStyle = "#dc2626";
  x.beginPath();
  x.arc(150, 150, 100, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = "#1d4ed8";
  x.fillRect(120, 120, 60, 60);
  const a = newAsset(c.toDataURL("image/png"), 300, 300);
  return addLayer(addAsset(d, a), newRasterLayer(d, "Logo", a.id, { width: 300, height: 300 }), null);
};
const motionStage = (d: StudioDocument): StudioDocument => {
  let o = addLayer(d, newShapeLayer({ x: 100, y: 280, shape: "ellipse", width: 160, height: 160, fill: "#7c5cff" } as never), null);
  o = addLayer(o, newTextLayer({ x: 420, y: 120, text: "Hola", fontSize: 96, color: "#111111", bold: true } as never), null);
  return o;
};
const eases = (c: StepCtx) => J(Object.values(keys(c.doc)).map((a) => a.tracks)) !== J(Object.values(keys(c.base)).map((a) => a.tracks));

export const vectorizar: Course = {
  id: "vectorizar",
  title: "Vectorizar",
  space: "foto",
  level: "Intermedio",
  blurb: "Convierte una imagen de píxeles en vectores editables que escalan sin perder calidad.",
  lessons: [
    {
      id: "vectorizar-logo",
      title: "De imagen a vectores",
      minutes: 6,
      space: "foto",
      goal: "Convertir un logo en imagen en capas de vector y retocarlo en Vector.",
      theory: [
        {
          title: "Píxeles vs. trazados",
          body: [
            "Si solo tienes un logo como imagen pequeña, al ampliarlo se ve borroso. Vectorizar traza los contornos de cada color y los convierte en formas editables.",
            "Funciona mejor con imágenes de pocos colores y bordes nítidos (logos, íconos, siluetas). En fotos complejas el resultado es más artístico que fiel.",
          ],
          tip: "Menos colores = trazado más limpio. Empieza con 4 o 6 y sube si hace falta.",
        },
      ],
      project: P("vectorizar", 900, 600),
      setup: logoPicture,
      steps: [
        {
          id: "trace",
          touch: "☰ → «Capa» → «Vectorizar capa…» y aplica.",
          sayTouch: "Con la capa «Logo» elegida, toca ☰ → Capa → Vectorizar capa… y acepta.",
          via: "menu",
          say: "Con la capa «Logo» seleccionada, abre Capa → Vectorizar capa… y acepta.",
          hint: "Menú «Capa» → «Vectorizar capa…» → botón de aplicar.",
          done: added("path"),
        },
        {
          id: "vector",
          say: "Ve al espacio Vector para ver las formas como trazados.",
          hint: "Haz clic en «Vector» arriba.",
          target: '[data-ws="vector"]',
          done: (c) => c.app.workspace === "vector",
        },
        {
          id: "fill",
          touch: "Toca una forma, abre el panel derecho y cambia «Relleno».",
          via: "right",
          say: "Cambia el color de una de las formas.",
          hint: "Selecciona una forma y cambia «Apariencia» → «Relleno» en el panel derecho.",
          done: (c) =>
            J(c.doc.layers.map((l) => (l.kind === "path" ? l.fill : null))) !==
            J(c.base.layers.map((l) => (l.kind === "path" ? l.fill : null))),
        },
      ],
      recap: [
        "Vectorizar traza cada color como una forma.",
        "Funciona mejor con pocos colores y bordes claros.",
        "El resultado se edita en Vector sin perder calidad.",
      ],
    },
  ],
};

export const video: Course = {
  id: "video",
  title: "Edición de video",
  space: "video",
  level: "Principiante",
  blurb: "Línea de tiempo, títulos, recortes y fundidos: lo esencial para armar un video.",
  lessons: [
    {
      id: "video-titulos",
      title: "Línea de tiempo y títulos",
      minutes: 6,
      space: "video",
      goal: "Entender la línea de tiempo y poner títulos con duración y fundidos.",
      theory: [
        {
          title: "El tiempo en capas",
          body: [
            "La línea de tiempo es una regla de tiempo con pistas apiladas: lo de arriba se ve por encima. Cada bloque es un clip con inicio y duración.",
            "El cabezal marca el instante que ves en la vista previa. Un título corto con fundido de entrada y salida se lee mejor que uno que aparece de golpe.",
          ],
          tip: "Un título necesita unos 3 segundos para leerse con calma.",
        },
      ],
      project: P("video"),
      steps: [
        {
          id: "title",
          touch: "Abre el panel izquierdo (pestaña del borde) → «Títulos» → «Título grande».",
          via: "left",
          say: "Abre Títulos en el panel izquierdo y añade «Título grande» a la línea de tiempo.",
          hint: "Pestaña «Títulos» → elige «Título grande».",
          space: "video",
          done: (c) => clips(c.doc).length > clips(c.base).length,
        },
        {
          id: "two",
          touch: "Panel izquierdo → «Títulos» → «Subtítulo».",
          via: "left",
          say: "Añade un segundo título (por ejemplo, el subtítulo).",
          hint: "En «Títulos» elige «Subtítulo».",
          done: (c) => clips(c.doc).length >= 2 && clips(c.doc).length > clips(c.base).length,
        },
        {
          id: "fade",
          touch: "Toca el clip, abre el panel derecho → «Fundidos».",
          via: "right",
          say: "Selecciona un clip y sube su fundido de entrada en el inspector.",
          why: "Evita que el título aparezca de golpe.",
          hint: "Haz clic en el clip y en el panel derecho → «Fundidos» sube «Fundido de entrada».",
          done: (c) => clips(c.doc).some((k) => k.fadeIn > (clips(c.base).find((b) => b.id === k.id)?.fadeIn ?? 0)),
        },
        {
          id: "len",
          touch: "Arrastra con el dedo el extremo derecho del bloque.",
          say: "Cambia la duración de un clip arrastrando su borde derecho.",
          hint: "Arrastra el extremo derecho del bloque en la línea de tiempo.",
          done: (c) =>
            clips(c.doc).some((k) => {
              const b = clips(c.base).find((x) => x.id === k.id);
              return !!b && k.duration !== b.duration;
            }),
        },
        {
          id: "export",
          via: "menu",
          touch: "☰ → «Archivo» → exportar video, o el botón «Exportar» sobre la vista.",
          say: "Abre Exportar para ver los formatos de salida.",
          hint: "Botón «Exportar» arriba a la derecha.",
          manual: true,
          done: () => false,
        },
      ],
      recap: [
        "La línea de tiempo organiza clips por pista y tiempo.",
        "Los fundidos suavizan entradas y salidas.",
        "La duración se ajusta arrastrando los bordes.",
      ],
    },
    {
      id: "video-reel",
      title: "Arma un reel con ritmo",
      minutes: 6,
      space: "video",
      goal: "Video vertical con texto que se anima palabra por palabra, un sticker y las zonas seguras a la vista.",
      theory: [
        {
          title: "Los primeros segundos",
          body: [
            "En vertical, el texto grande y en movimiento sostiene la atención, pero la plataforma tapa los bordes con sus botones.",
            "La música de la biblioteca de cada plataforma se agrega en su app al publicar; aquí usa audio tuyo o con licencia.",
          ],
          tip: "Deja lo importante dentro de la línea punteada de la guía.",
        },
      ],
      project: P("video"),
      steps: [
        {
          id: "format",
          say: "Pon el lienzo en vertical con «Reel 9:16».",
          hint: "Botón «Reel 9:16», arriba a la izquierda.",
          target: '[data-testid="reel-format"]',
          done: (c) => c.doc.height > c.doc.width,
        },
        {
          id: "title",
          touch: "Panel izquierdo → «Títulos» → «Título grande».",
          via: "left",
          say: "Añade un título a la línea de tiempo.",
          hint: "«Títulos» → «Título grande».",
          done: (c) => clips(c.doc).some((k) => k.kind === "title"),
        },
        {
          id: "words",
          touch: "Toca el título → panel derecho → «Palabra por palabra».",
          via: "right",
          say: "Con el título elegido, escoge una animación en «Palabra por palabra».",
          hint: "Panel derecho → «Palabra por palabra» → «Animación».",
          done: (c) => clips(c.doc).some((k) => !!k.caption),
        },
        {
          id: "sticker",
          touch: "Panel izquierdo → «Stickers».",
          via: "left",
          say: "Añade un sticker.",
          hint: "Pestaña «Stickers» → toca uno.",
          target: '[data-testid="tab-stickers"]',
          done: (c) => clips(c.doc).filter((k) => k.kind === "media" && !!k.enter).length > 0,
        },
      ],
      recap: ["Vertical, texto corto y dentro de la zona segura.", "El movimiento acompaña al mensaje; no lo tapa."],
    },
    {
      id: "video-cortes",
      title: "Cortar y mover clips",
      minutes: 5,
      space: "video",
      goal: "Dividir un clip en dos y reordenar las piezas, la base de todo montaje.",
      theory: [
        {
          title: "Montaje",
          body: [
            "Cortar es dividir un clip en el cabezal para quitar lo que sobra o reordenar. Mover es arrastrar el bloque a otro momento de la línea de tiempo.",
            "Los cortes limpios en el momento de una acción o una pausa se notan menos.",
          ],
          tip: "Atajo: S corta el clip en el cabezal.",
        },
      ],
      project: P("cortes"),
      steps: [
        {
          id: "title",
          touch: "Panel izquierdo → «Títulos» → «Título grande».",
          via: "left",
          say: "Añade un título a la línea de tiempo (pestaña Títulos).",
          hint: "«Títulos» → «Título grande».",
          done: (c) => clips(c.doc).length > clips(c.base).length,
        },
        {
          id: "split",
          touch: "Toca la regla de tiempo y luego «Cortar».",
          say: "Mueve el cabezal al medio del clip y pulsa Cortar (S).",
          hint: "Clic en la regla de tiempo y botón «Cortar».",
          target: '[data-testid="split"]',
          done: (c) => clips(c.doc).length > clips(c.base).length,
        },
        {
          id: "move",
          touch: "Arrastra una pieza con el dedo.",
          say: "Arrastra una de las piezas para cambiar su posición.",
          hint: "Arrastra el bloque a la derecha.",
          done: (c) =>
            clips(c.doc).some((k) => {
              const b = clips(c.base).find((x) => x.id === k.id);
              return !!b && k.start !== b.start;
            }),
        },
      ],
      recap: ["Cortar divide un clip en el cabezal.", "Arrastrar reordena el montaje."],
    },
  ],
};

export const motion: Course = {
  id: "motion",
  title: "Animación (Motion)",
  space: "motion",
  level: "Principiante",
  blurb: "Fotogramas clave y suavizado para dar vida a formas y textos.",
  lessons: [
    {
      id: "motion-keyframes",
      title: "Tu primera animación",
      minutes: 7,
      space: "motion",
      goal: "Mover una forma entre dos puntos con fotogramas clave y suavizar el movimiento.",
      theory: [
        {
          title: "Fotogramas clave",
          body: [
            "Animar es decir «en este segundo, la forma está aquí; en este otro, está allá». Esos momentos son fotogramas clave; el programa calcula todo lo que hay entre ellos.",
            "Un movimiento a velocidad constante parece robótico. El suavizado (ease) acelera y frena como los objetos reales.",
          ],
          tip: "Los movimientos de 0,3 a 0,8 segundos se sienten ágiles; más largos se sienten pesados.",
        },
      ],
      project: P("motion"),
      setup: motionStage,
      steps: [
        {
          id: "on",
          touch: "Toca el círculo, abre el panel derecho → «Propiedades» y toca el cronómetro de Posición X.",
          via: "right",
          say: "Activa el cronómetro de «Posición» de la forma para animarla.",
          hint: "Selecciona el círculo y pulsa el cronómetro junto a «Posición X».",
          space: "motion",
          done: (c) => keyCount(c.doc) > keyCount(c.base),
        },
        {
          id: "move",
          touch: "Arrastra el cabezal a 2 s y mueve el círculo en la vista.",
          say: "Mueve el cabezal a otro momento y cambia la posición del círculo.",
          why: "Esto crea el segundo fotograma clave.",
          hint: "Arrastra el cabezal a 2 s y mueve el círculo en el lienzo.",
          done: (c) => keyCount(c.doc) >= 2 && keyCount(c.doc) > keyCount(c.base),
        },
        {
          id: "ease",
          touch: "Toca el rombo y abre el panel derecho → «Suavizado».",
          via: "right",
          say: "Selecciona un fotograma clave y cambia su suavizado.",
          hint: "Haz clic en el rombo del fotograma y usa la sección «Suavizado» del panel derecho.",
          done: eases,
        },
        {
          id: "play",
          touch: "Toca ▶ en la línea de tiempo.",
          say: "Reproduce la animación con el botón de play.",
          hint: "Botón ▶ de la línea de tiempo o barra espaciadora.",
          manual: true,
          done: () => false,
        },
        {
          id: "export",
          touch: "Toca «Exportar Video MP4» o ☰ para ver los formatos.",
          say: "Explora los formatos de exportación (GIF, Lottie, MP4).",
          hint: "Botón «Exportar».",
          manual: true,
          done: () => false,
        },
      ],
      recap: ["Dos fotogramas clave crean un movimiento.", "El suavizado hace que se sienta natural.", "Se exporta a GIF, Lottie o video."],
    },
  ],
};
