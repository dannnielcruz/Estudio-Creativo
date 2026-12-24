import type { Course, Lesson, Step, StepCtx, Theory } from "../types";
import { J } from "../checks";
import { sunsetFile } from "../practice";
import { importFiles } from "../../video/videoStore";
import { useDevelop } from "../../developStore";
import type { StudioDocument, VClip } from "@estudio/document";

/** Ruta de Video: lenguaje, montaje y acabado profesional. */

const clips = (d: StudioDocument) => d.timeline.tracks.flatMap((t) => t.clips);
/** Algún clip que ya existía cambió según `pred`. */
const clipChanged = (pred: (now: VClip, was: VClip) => boolean) => (c: StepCtx) =>
  clips(c.doc).some((k) => {
    const w = clips(c.base).find((b) => b.id === k.id);
    return !!w && pred(k, w);
  });

const step = (id: string, say: string, hint: string, done: Step["done"], via: Step["via"] = "right"): Step => ({
  id,
  say,
  hint,
  touch: hint,
  via,
  done,
});
const look = (id: string, say: string, hint: string): Step => ({ id, say, hint, manual: true, done: () => false });
const t = (title: string, ...body: string[]): Theory => ({ title, body });

let presetsBefore = 0;
const practiceClips = async () => {
  presetsBefore = useDevelop.getState().presets.length;
  await importFiles([await sunsetFile("toma-1.png", true), await sunsetFile("toma-2.png")], { addToTimeline: true, at: 0 });
};

const lesson = (id: string, title: string, minutes: number, goal: string, theory: Theory[], steps: Step[], recap: string[]): Lesson => ({
  id,
  title,
  minutes,
  goal,
  space: "video",
  theory: [{ title: "Míralo paso a paso", body: [], demo: id }, ...theory],
  project: { name: `Práctica: ${title.toLowerCase()}`, width: 1280, height: 720, background: "#000000" },
  after: practiceClips,
  steps,
  recap,
});

export const video1: Course = {
  id: "video1",
  title: "Video 1: el lenguaje",
  space: "video",
  level: "Principiante",
  blurb: "Planos, ritmo y guion: lo que decides antes de tocar la línea de tiempo.",
  lessons: [
    lesson(
      "vid-planos",
      "Planos y ángulos",
      8,
      "Elegir qué tan cerca y desde dónde mirar.",
      [
        t(
          "Cada plano dice algo",
          "General: dónde estamos. Medio: quién y qué hace. Primer plano: qué siente. Detalle: qué importa.",
          "Desde abajo, el sujeto se ve grande; desde arriba, pequeño; a su altura, de igual a igual.",
        ),
      ],
      [
        step(
          "scale",
          "Convierte la primera toma en un primer plano: sube su «Escala».",
          "Elige el primer clip → panel derecho → «Escala».",
          clipChanged((k, w) => k.scale > w.scale),
        ),
        step(
          "move",
          "Reencuadra moviéndola en «X» o «Y».",
          "Panel derecho → «Posición».",
          clipChanged((k, w) => k.x !== w.x || k.y !== w.y),
        ),
        look("name", "Mira las dos tomas: ¿cuál es general y cuál de detalle?", "Alternar tamaños de plano mantiene el interés."),
      ],
      ["Empieza situando y luego acércate.", "Cambiar mucho de tamaño disimula el corte."],
    ),
    lesson(
      "vid-ritmo",
      "Continuidad y ritmo",
      8,
      "Decidir cuánto dura cada toma.",
      [
        t(
          "Cuánto aguanta un plano",
          "Un plano dura lo que tarda en entenderse. Tomas cortas dan energía; largas, calma.",
          "Para que un corte no se note: corta en el movimiento y respeta hacia dónde mira o avanza el sujeto.",
        ),
      ],
      [
        step(
          "short",
          "Acorta una toma arrastrando su borde.",
          "Arrastra el extremo de un bloque.",
          clipChanged((k, w) => k.duration < w.duration),
          undefined,
        ),
        step(
          "long",
          "Alarga otra para que respire.",
          "Arrastra el extremo del otro bloque.",
          clipChanged((k, w) => k.duration > w.duration),
          undefined,
        ),
        look("play", "Reproduce: ¿se siente el ritmo que querías?", "Barra espaciadora o el botón de reproducir."),
      ],
      ["El ritmo se decide con la duración.", "Corta cuando la toma ya dijo lo suyo."],
    ),
    lesson(
      "vid-guion",
      "Guion y storyboard",
      10,
      "Planear una historia en seis planos.",
      [
        t(
          "Antes de grabar",
          "Una frase: quién quiere qué y qué lo impide. Después, una lista de planos con lo que se ve y lo que se oye.",
          "El storyboard puede ser de monigotes: importa el encuadre, no el dibujo.",
        ),
      ],
      [
        look(
          "idea",
          "Escribe en una frase la historia de un video de 30 segundos.",
          "Ejemplo: «Alguien quiere café y la cafetera no coopera».",
        ),
        look("six", "Dibuja seis planos: general, medio, detalle, reacción, acción y cierre.", "En papel, o en Foto con seis rectángulos."),
        look("sound", "Anota debajo de cada uno qué se oye.", "Voz, música, ambiente o silencio."),
      ],
      ["Planear ahorra horas de montaje."],
    ),
  ],
};

export const video3: Course = {
  id: "video3",
  title: "Video 2: montaje",
  space: "video",
  level: "Intermedio",
  blurb: "Transiciones con intención, sonido y un reel vertical.",
  lessons: [
    lesson(
      "vid-transiciones",
      "Transiciones con intención",
      7,
      "Usar una transición solo cuando cuenta algo.",
      [
        t(
          "El corte es la transición normal",
          "Un fundido cruzado sugiere que pasó tiempo. A negro cierra un capítulo. Lo vistoso distrae si se repite.",
        ),
      ],
      [
        step(
          "trans",
          "Pon una transición entre las dos tomas.",
          "Elige el segundo clip → panel derecho → «Transición».",
          clipChanged((k, w) => J(k.transition) !== J(w.transition)),
        ),
        step(
          "fade",
          "Termina con un fundido de salida.",
          "Último clip → «Fundidos» → salida.",
          clipChanged((k, w) => k.fadeOut > w.fadeOut),
        ),
        look("why", "¿Qué le dice al espectador esa transición?", "Si no dice nada, deja el corte."),
      ],
      ["Corte por defecto.", "Cada transición debe tener un motivo."],
    ),
    lesson(
      "vid-sonido",
      "Sonido: voz, música y cortes J y L",
      9,
      "Mezclar para que se entienda la voz.",
      [
        t(
          "Se perdona la imagen antes que el audio",
          "La voz manda. La música va claramente por debajo mientras alguien habla.",
          "Corte J: oyes la siguiente toma antes de verla. Corte L: el audio de la anterior sigue sobre la nueva imagen.",
        ),
      ],
      [
        step(
          "vol",
          "Baja el volumen de una toma, como harías con la música bajo la voz.",
          "Elige un clip → «Volumen».",
          clipChanged((k, w) => k.volume < w.volume),
        ),
        step(
          "in",
          "Suaviza la entrada del sonido con un fundido.",
          "«Fundidos» → entrada.",
          clipChanged((k, w) => k.fadeIn > w.fadeIn),
        ),
        look(
          "jl",
          "Con tu propio video: separa audio e imagen en pistas y adelanta el sonido para un corte J.",
          "Las pistas de audio aceptan archivos de sonido.",
        ),
      ],
      ["Voz clara primero.", "J y L hacen que la conversación fluya."],
    ),
  ],
};

export const video4: Course = {
  id: "video4",
  title: "Video 3: acabado profesional",
  space: "video",
  level: "Intermedio",
  blurb: "Color con tus preajustes, subtítulos, marcadores y entrega.",
  lessons: [
    lesson(
      "vid-preajustes",
      "Corregir y crear tu preajuste de color",
      10,
      "Igualar tomas y guardar un look.",
      [
        t(
          "Primero corrige, después estiliza",
          "Iguala exposición y balance entre tomas. Luego aplica el mismo estilo a todas.",
          "Tus preajustes son los mismos que en Revelado y se pueden exportar a un archivo para otro equipo.",
        ),
      ],
      [
        step(
          "exp",
          "Corrige la exposición de la primera toma.",
          "Primer clip → «Color» → «Exposición».",
          clipChanged((k, w) => J(k.adjustments) !== J(w.adjustments)),
        ),
        step(
          "save",
          "Ponle nombre y guárdalo como preajuste.",
          "«Color» → «Nombre del preajuste» → «Guardar».",
          () => useDevelop.getState().presets.length > presetsBefore,
        ),
        step(
          "apply",
          "Aplícalo a la segunda toma.",
          "Segundo clip → «Color» → toca tu preajuste.",
          clipChanged((k, w) => J(k.adjustments) !== J(w.adjustments)),
        ),
      ],
      ["Un preajuste mantiene la serie pareja.", "Revisa cada toma: la luz cambia."],
    ),
    lesson(
      "vid-entrega",
      "Marcadores, subtítulos y entrega",
      8,
      "Cerrar un video para publicarlo.",
      [
        t(
          "Cada plataforma pide lo suyo",
          "Vertical 9:16 para reels e historias, 16:9 para pantalla ancha. Deja margen: los botones de la app tapan los bordes.",
          "Muchas personas ven sin sonido: subtitula.",
        ),
      ],
      [
        step(
          "mark",
          "Marca el momento más importante.",
          "Coloca el cabezal y pulsa M, o el botón de marcador.",
          (c) => (c.doc.timeline.markers?.length ?? 0) > (c.base.timeline.markers?.length ?? 0),
          undefined,
        ),
        look("subs", "Importa subtítulos .srt si los tienes, o añade un título como subtítulo.", "Panel izquierdo → «Títulos»."),
        look("export", "Abre Exportar y revisa formato, tamaño y calidad.", "Botón «Exportar»."),
      ],
      ["Exporta en la forma de la plataforma.", "Mira el video completo antes de publicar."],
    ),
    lesson(
      "vid-voz",
      "Voz desde un guion",
      10,
      "Narrar un reel frase por frase, con la música por debajo.",
      [
        t(
          "Una frase, una idea",
          "Escribe como hablas y corta en frases cortas: si cambias una, solo esa se vuelve a grabar o generar.",
          "Deja un respiro con [pausa] y baja la música cuando entra la voz.",
          "La voz generada se instala en una Mac con chip Apple o en Windows. En la tablet y en una Mac con Intel puedes escribir el guion e importar tu grabación.",
        ),
        t(
          "Solo voces con permiso",
          "Registra tu voz o la de alguien que te dio permiso. Nunca la de famosos ni de terceros.",
          "Graba de 20 a 30 segundos en un cuarto callado y sin eco, hablando como en tus videos: así se parece más.",
          "Al publicar un video con voz generada, márcalo como contenido hecho con IA.",
        ),
      ],
      [
        {
          ...step("line", "Abre «Guion», añade una frase y escribe lo que vas a decir.", "Panel izquierdo → «Guion» → «+ Frase».", (c) => !!c.doc.voice?.lines.some((l) => l.text.trim().length > 3), "left"),
          target: '[data-testid="voice-add-line"] | [data-testid="tab-voice"]',
        },
        {
          ...step("pause", "Haz un silencio: escribe [pausa] dentro de la frase.", "Toca el texto de la frase y escribe [pausa] donde quieras respirar.", (c) => !!c.doc.voice?.lines.some((l) => /\[pausa[^\]]*\]/i.test(l.text)), "left"),
          target: '[data-testid="voice-text"] | [data-testid="tab-voice"]',
        },
        look("audio", "Ponle audio: «Importar audio» con tu grabación, o «Generar» si ya instalaste la voz.", "Los dos botones están debajo de la frase."),
        {
          ...step("duck", "Elige cuánto baja la música bajo la voz.", "Panel «Guion» → «Música bajo la voz».", (c) => (c.doc.timeline.duckDb ?? 0) !== (c.base.timeline.duckDb ?? 0), "left"),
          target: '[data-testid="voice-duck"] | [data-testid="tab-voice"]',
        },
        look("export", "Abre Exportar: revisa «Volumen» y el aviso de contenido hecho con IA.", "Botón «Exportar»."),
      ],
      ["Frases cortas: corregir cuesta menos.", "Voz siempre por encima de la música.", "Voz generada: avisa que es IA al publicar."],
    ),
  ],
};
