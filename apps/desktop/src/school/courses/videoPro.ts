import type { StudioDocument, VClip } from "@estudio/document";
import type { Course, Lesson, Step, StepCtx, Theory } from "../types";
import { sunsetFile } from "../practice";
import { importFiles, useVideo } from "../../video/videoStore";

/** Video, nivel profesional: ordenar el proyecto, subtitular, mezclar y entregar. */

const clips = (d: StudioDocument) => d.timeline.tracks.flatMap((t) => t.clips);
const changedClip = (pred: (now: VClip, was: VClip) => boolean) => (c: StepCtx) =>
  clips(c.doc).some((k) => {
    const w = clips(c.base).find((b) => b.id === k.id);
    return !!w && pred(k, w);
  });
const cues = (d: StudioDocument) => d.timeline.tracks.filter((t) => t.subtitles).flatMap((t) => t.clips);

/** Música de práctica: un acorde suave de 6 segundos, generado aquí (sin derechos de terceros). */
function practiceMusic(): File {
  const rate = 22050,
    n = rate * 6;
  const buf = new DataView(new ArrayBuffer(44 + n * 2));
  const text = (at: number, s: string) => [...s].forEach((ch, i) => buf.setUint8(at + i, ch.charCodeAt(0)));
  text(0, "RIFF");
  buf.setUint32(4, 36 + n * 2, true);
  text(8, "WAVEfmt ");
  buf.setUint32(16, 16, true);
  buf.setUint16(20, 1, true);
  buf.setUint16(22, 1, true);
  buf.setUint32(24, rate, true);
  buf.setUint32(28, rate * 2, true);
  buf.setUint16(32, 2, true);
  buf.setUint16(34, 16, true);
  text(36, "data");
  buf.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const s = [262, 330, 392].reduce((a, f) => a + Math.sin((2 * Math.PI * f * i) / rate), 0) / 3;
    buf.setInt16(44 + i * 2, Math.round(s * 9000), true);
  }
  return new File([buf.buffer], "musica-de-practica.wav", { type: "audio/wav" });
}

const practice = async () => {
  useVideo.setState({ exportOpen: false });
  await importFiles([await sunsetFile("toma-1.png", true), await sunsetFile("toma-2.png")], { addToTimeline: true, at: 0 });
  await importFiles([practiceMusic()], { addToTimeline: true, at: 0 });
};

const step = (id: string, say: string, hint: string, done: Step["done"], extra: Partial<Step> = {}): Step => ({
  id,
  say,
  hint,
  touch: hint,
  done,
  ...extra,
});
const look = (id: string, say: string, hint: string): Step => ({ id, say, hint, touch: hint, manual: true, done: () => false });
const t = (title: string, ...body: string[]): Theory => ({ title, body });

const lesson = (id: string, title: string, minutes: number, goal: string, theory: Theory[], steps: Step[], recap: string[]): Lesson => ({
  id,
  title,
  minutes,
  goal,
  space: "video",
  theory,
  project: { name: `Práctica: ${title.toLowerCase()}`, width: 1920, height: 1080, background: "#000000" },
  after: practice,
  steps,
  recap,
});

export const videoPro: Course = {
  id: "video5",
  title: "Video 4: nivel profesional",
  space: "video",
  level: "Intermedio",
  blurb: "Ordenar el proyecto, subtitular, mezclar el sonido y entregar para cada plataforma.",
  lessons: [
    lesson(
      "vid-organizar",
      "Organizar un proyecto",
      8,
      "Trabajar con orden para poder corregir sin romper lo hecho.",
      [
        t(
          "El orden se paga al corregir",
          "Una pista para cada cosa: imagen principal, apoyos, voz, música y efectos.",
          "Los marcadores señalan cambios de tema y puntos a revisar. Guarda el proyecto .estudio junto a sus medios.",
        ),
      ],
      [
        step(
          "track",
          "Añade una pista de video para los apoyos.",
          "Al final de las pistas → «+ Pista de video».",
          (c) => c.doc.timeline.tracks.filter((x) => x.kind === "video").length > c.base.timeline.tracks.filter((x) => x.kind === "video").length,
          { target: '.tl-add button | [data-testid="timeline"]' },
        ),
        step(
          "mark",
          "Marca el inicio de la segunda toma.",
          "Coloca el cabezal en la regla y pulsa M, o el botón de marcador.",
          (c) => (c.doc.timeline.markers?.length ?? 0) > (c.base.timeline.markers?.length ?? 0),
          { target: '[data-testid="marker-add"]' },
        ),
        step(
          "cut",
          "Corta un clip en dos para dejar fuera lo que sobra.",
          "Selecciona un clip, mueve el cabezal dentro de él y usa «Cortar» (S).",
          (c) => clips(c.doc).length > clips(c.base).length,
          { target: '[data-testid="split"]' },
        ),
        look("save", "Guarda el proyecto con un nombre que diga cliente, pieza y versión.", "Botón «Guardar». Por ejemplo: «cafe-reel-v2»."),
      ],
      ["Una pista, una función.", "Marcadores para volver rápido.", "Versiones con nombre claro."],
    ),
    lesson(
      "vid-subtitulos",
      "Subtítulos que se leen",
      8,
      "Que el video se entienda sin sonido.",
      [
        t(
          "Cortos y a tiempo",
          "Máximo dos líneas, frases completas y en pantalla el tiempo suficiente para leerlas dos veces.",
          "Deja margen abajo: los botones de cada red tapan los bordes. Los subtítulos también se exportan como archivo .srt.",
        ),
      ],
      [
        step("tab", "Abre la pestaña «Subtítulos».", "Panel izquierdo → «Subtítulos».", () => useVideo.getState().panel === "subs", {
          target: '[data-testid="tab-subs"]',
          via: "left",
        }),
        step("add", "Añade una línea en el cabezal.", "«Línea en el cabezal».", (c) => cues(c.doc).length > cues(c.base).length, {
          target: '[data-testid="cue-add"] | [data-testid="tab-subs"]',
          via: "left",
        }),
        step(
          "text",
          "Escribe una frase corta en la línea.",
          "Toca el texto de la línea, escribe y sal del cuadro.",
          (c) => cues(c.doc).some((k) => cues(c.base).find((b) => b.id === k.id)?.title?.text !== k.title?.text),
          { target: '[data-testid="cue-text"] | [data-testid="tab-subs"]', via: "left" },
        ),
        look("export", "Abre «Exportar»: decide si el texto va escrito sobre la imagen o en un .srt aparte.", "Botón «Exportar» → «Subtítulos»."),
      ],
      ["Frases cortas.", "Revisa la ortografía antes de publicar."],
    ),
    lesson(
      "vid-mezcla",
      "Mezcla y niveles",
      9,
      "Que la voz mande y la música acompañe.",
      [
        t(
          "Primero la voz",
          "La música va claramente por debajo de la voz, y sube solo cuando nadie habla.",
          "Un fundido al final evita el corte brusco. Al exportar, iguala el volumen al de las redes (-14 LUFS).",
        ),
      ],
      [
        step(
          "volume",
          "Baja el volumen de la música a la mitad, o menos.",
          "Selecciona el clip de música → «Volumen».",
          changedClip((k, w) => k.volume < w.volume),
          { via: "right" },
        ),
        step("fade", "Ponle un fundido de salida.", "Con la música elegida → «Fundidos» → «Fundido de salida».", changedClip((k, w) => k.fadeOut > w.fadeOut), {
          via: "right",
        }),
        step(
          "mute",
          "Silencia una pista para escuchar lo demás, y déjala como prefieras.",
          "El altavoz junto al nombre de la pista de audio.",
          (c) => c.doc.timeline.tracks.some((x) => x.muted !== !!c.base.timeline.tracks.find((b) => b.id === x.id)?.muted),
        ),
        step("open", "Abre «Exportar» y busca «Volumen».", "Botón «Exportar» → marca «Volumen» para -14 LUFS.", () => useVideo.getState().exportOpen, {
          target: '[data-testid="export"]',
          via: "menu",
        }),
      ],
      ["Voz clara, música detrás.", "Escucha con audífonos y con la bocina del teléfono."],
    ),
    lesson(
      "vid-plataformas",
      "Entregar para cada plataforma",
      8,
      "Adaptar la misma pieza a vertical y pantalla ancha.",
      [
        t(
          "La forma cambia el encuadre",
          "Reels, TikTok e historias: 9:16 (1080 × 1920). YouTube y presentaciones: 16:9 (1920 × 1080).",
          "Al cambiar de forma, revisa cada toma: lo importante debe quedar dentro y lejos de los bordes.",
        ),
      ],
      [
        step("reel", "Cambia el lienzo a vertical con «Reel 9:16».", "Botón «Reel 9:16» sobre la vista previa.", (c) => c.doc.width === 1080 && c.doc.height === 1920, {
          target: '[data-testid="reel-format"]',
        }),
        step(
          "frame",
          "Reencuadra una toma para que lo importante quede dentro.",
          "Selecciona un clip → cambia su escala o posición en el panel.",
          changedClip((k, w) => k.x !== w.x || k.y !== w.y || k.scale !== w.scale),
          { via: "right" },
        ),
        step("open", "Abre «Exportar» y elige el tamaño.", "Botón «Exportar» → «Tamaño».", () => useVideo.getState().exportOpen, {
          target: '[data-testid="export"]',
          via: "menu",
        }),
        look("project", "Proyecto final: un video de marca de 30 a 60 s con subtítulos, música mezclada y dos versiones.", "Usa tus propios videos. Míralo completo sin sonido y luego solo con sonido."),
      ],
      ["Un archivo por plataforma.", "Mira la pieza completa antes de publicar."],
    ),
  ],
};
