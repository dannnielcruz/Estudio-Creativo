import { addLayer, newRasterLayer, type StudioDocument } from "@estudio/document";
import type { Course, Lesson, Step, StepCtx, Theory } from "../types";
import { added, strokes } from "../checks";
import { withPicture } from "../practice";
import { createCanvas } from "../../render";
import { useApp } from "../../store";
import { useDraw } from "../../draw/drawStore";
import { useTimelapse } from "../../draw/timelapse";
import { paper, practice, review, t } from "./dibujoBase";

/** El modo Dibujo: pinceles, capas, simetría, perspectiva, corrección de formas, relleno con referencia y video. */

const brush = () => {
  const o = useApp.getState().options;
  return JSON.stringify([o.brushTip, o.brushSize, o.brushHardness, o.brushSpacing, o.brushTexture, o.brushPressureOpacity]);
};
let brushBefore = "";
/** Cada lección empieza sin ayudas puestas, para que el paso de activarlas signifique algo. */
const reset = () => {
  brushBefore = brush();
  useDraw.getState().set({ symmetry: "off", perspective: "off", vps: null, shapeAssist: true });
};

const trace = (id: string, say: string, n: number, hint: string): Step => ({ id, say, hint, touch: hint, done: strokes(n) });
const el = (testid: string, open: string) => `[data-testid="${testid}"] | [data-testid="${open}"] | [data-testid="draw-collapse"]`;
const assist = (id: string, say: string, testid: string, hint: string, done: () => boolean): Step => ({
  id,
  say,
  hint,
  touch: hint,
  target: el(testid, "draw-assist"),
  done,
});
const layerOf = (c: StepCtx, name: string) => c.doc.layers.find((l) => l.name === name);

const lesson = (
  id: string,
  title: string,
  minutes: number,
  goal: string,
  theory: Theory,
  steps: Step[],
  recap: string[],
  setup = practice(),
): Lesson => ({
  id,
  title,
  minutes,
  goal,
  space: "dibujo",
  theory: [theory],
  project: paper(title.toLowerCase()),
  setup,
  after: reset,
  steps,
  recap,
});

/** Un círculo y una casa en línea negra, con una capa de color vacía encima. */
const inkAndColor = (doc: StudioDocument): StudioDocument => {
  const c = createCanvas(doc.width, doc.height);
  const x = c.getContext("2d")!;
  x.strokeStyle = "#111111";
  x.lineWidth = 7;
  x.lineJoin = "round";
  x.beginPath();
  x.arc(doc.width * 0.26, doc.height * 0.5, doc.height * 0.24, 0, Math.PI * 2);
  x.stroke();
  x.beginPath();
  x.moveTo(doc.width * 0.55, doc.height * 0.8);
  x.lineTo(doc.width * 0.55, doc.height * 0.48);
  x.lineTo(doc.width * 0.7, doc.height * 0.24);
  x.lineTo(doc.width * 0.85, doc.height * 0.48);
  x.lineTo(doc.width * 0.85, doc.height * 0.8);
  x.closePath();
  x.stroke();
  const out = withPicture(doc, "Líneas", c);
  return addLayer(out, newRasterLayer(out, "Color", null, { width: doc.width, height: doc.height }), null);
};

export const dibujoModo: Course = {
  id: "dibujo-modo",
  title: "Dibujo: tu mesa de trabajo",
  space: "dibujo",
  level: "Principiante",
  blurb: "El modo Dibujo a fondo: pinceles, capas, simetría, perspectiva, formas y color.",
  lessons: [
    lesson(
      "dm-pinceles",
      "Pinceles, borrador y capas",
      8,
      "Conocer la cápsula de herramientas y dibujar en capas separadas.",
      t("Una herramienta para cada trazo", [
        "El lápiz sirve para buscar la forma, la tinta para decidirla y los pinceles anchos para rellenar y sombrear.",
        "Las capas separan el boceto de la línea final: puedes borrar una sin tocar la otra.",
        "En el modo Dibujo trabajas sobre las mismas capas que en Foto.",
      ]),
      [
        {
          id: "pick",
          say: "Toca el número de tamaño en la cápsula y elige otro pincel, por ejemplo Lápiz, en «Boceto».",
          hint: "Cápsula → número de tamaño → «Boceto» → «Lápiz».",
          target: `[data-testid="draw-preset-lapiz"] | [data-testid="draw-group-Boceto"] | ${el("draw-settings", "draw-brush")}`,
          done: () => brush() !== brushBefore,
        },
        trace("sketch", "Haz un boceto rápido con tres trazos.", 3, "Trazos sueltos y sin miedo: es un borrador."),
        {
          id: "erase",
          say: "Cambia al borrador.",
          hint: "El icono de goma en la cápsula, o la tecla E.",
          touch: "Toca la goma en la cápsula.",
          target: el("draw-eraser", "draw-collapse"),
          done: (c) => c.tool === "eraser",
        },
        {
          id: "layer",
          say: "Crea una capa nueva para la línea final.",
          hint: "Panel de capas → botón «+».",
          target: '.sidepanel button[title="Nueva capa"] | [data-testid="draw-layers"]',
          via: "right",
          done: added("raster"),
        },
        {
          id: "brush-back",
          say: "Vuelve al pincel.",
          hint: "El icono de pincel en la cápsula, o la tecla B.",
          touch: "Toca el pincel en la cápsula.",
          target: el("draw-brush", "draw-collapse"),
          done: (c) => c.tool === "brush",
        },
        trace("ink", "Repasa tu boceto en la capa nueva con dos trazos decididos.", 2, "Más lento que el boceto, pero de una sola pasada."),
      ],
      ["Boceto y línea final en capas distintas.", "Cambia de pincel según lo que quieras hacer."],
    ),
    lesson(
      "dm-simetria",
      "Simetría: espejo y radial",
      7,
      "Dibujar la mitad y que la app complete el resto.",
      t("Lo que se repite, se dibuja una vez", [
        "El espejo sirve para rostros de frente, vasijas, insectos o logotipos.",
        "La simetría radial reparte tu trazo alrededor del centro: flores, mandalas, rosetones.",
        "Los seres vivos no son simétricos del todo: al terminar, quita la simetría y añade diferencias.",
      ]),
      [
        assist("mirror", "Abre «Simetría y guías» y elige «Espejo».", "draw-sym-vertical", "Botón de simetría de la cápsula → «Espejo».", () => useDraw.getState().symmetry === "vertical"),
        trace("half", "Dibuja media vasija a un lado del eje, con cuatro trazos.", 4, "El otro lado aparece solo."),
        assist("radial", "Ahora elige «Radial».", "draw-sym-radial", "«Simetría y guías» → «Radial»; puedes cambiar las divisiones.", () => useDraw.getState().symmetry === "radial"),
        trace("flower", "Dibuja pétalos desde el centro, con tres trazos.", 3, "Curvas que salgan del centro."),
        assist("off", "Quita la simetría para seguir libre.", "draw-sym-off", "«Simetría y guías» → «Sin simetría».", () => useDraw.getState().symmetry === "off"),
      ],
      ["Espejo para lo frontal, radial para lo circular.", "Rompe la simetría al final para dar vida."],
    ),
    lesson(
      "dm-perspectiva",
      "Guías de perspectiva",
      9,
      "Usar uno y dos puntos de fuga sin trazar las guías a mano.",
      t("La guía sigue tu primer impulso", [
        "Con un punto de fuga ves de frente un pasillo o una calle; con dos, la esquina de un edificio.",
        "Cada trazo toma la dirección con la que empieza: horizontal, vertical o hacia un punto de fuga.",
        "Arrastra los círculos para mover los puntos. Más separados, la imagen se ve menos deformada.",
      ]),
      [
        assist("one", "Abre «Simetría y guías» y elige «1 punto».", "draw-persp-one", "Botón de simetría de la cápsula → «1 punto».", () => useDraw.getState().perspective === "one"),
        trace("corridor", "Dibuja un pasillo: cuatro líneas que salgan hacia el punto.", 4, "Empieza cada trazo apuntando al círculo."),
        assist("two", "Cambia a «2 puntos».", "draw-persp-two", "«Simetría y guías» → «2 puntos».", () => useDraw.getState().perspective === "two"),
        trace("corner", "Dibuja la esquina de un edificio con seis trazos.", 6, "Primero la arista vertical; después, hacia cada punto."),
        assist("off", "Quita las guías.", "draw-persp-off", "«Simetría y guías» → «Sin perspectiva».", () => useDraw.getState().perspective === "off"),
      ],
      ["Verticales rectas y lo demás a los puntos.", "Separa los puntos de fuga para evitar deformaciones."],
    ),
    lesson(
      "dm-formas",
      "Líneas y formas limpias",
      6,
      "Enderezar un trazo dejando quieto el lápiz al terminar.",
      t("Dibuja y espera", [
        "Si al terminar un trazo dejas quieto el puntero un momento, la app lo convierte en recta, elipse o rectángulo.",
        "Se enciende y se apaga en «Simetría y guías»; aquí empieza encendido.",
        "Úsalo para objetos fabricados. En lo orgánico, el pulso a mano alzada se ve mejor.",
      ]),
      [
        trace("line", "Traza una línea y, sin soltar, quédate quieto hasta que se enderece.", 1, "No levantes el lápiz ni sueltes el botón: espera un instante."),
        trace("circle", "Dibuja un círculo y vuelve a esperar antes de soltar.", 1, "Cierra la vuelta y quédate quieto."),
        trace("rect", "Ahora un rectángulo, de un solo trazo.", 1, "Cuatro lados seguidos y espera al final."),
        review("¿las formas quedaron donde querías?; prueba una sin esperar y compara."),
      ],
      ["Esperar al final corrige la forma.", "No todo necesita ser perfecto."],
    ),
    lesson(
      "dm-color",
      "Colorear sin salirse y grabar el proceso",
      10,
      "Rellenar usando las líneas de otra capa, sombrear por dentro y guardar el video.",
      t("La línea manda, el color va aparte", [
        "Si marcas la capa de línea como referencia, el bote respeta sus bordes aunque pintes en otra capa.",
        "«Solo sobre lo pintado» deja sombrear sin salirte de la mancha.",
        "La grabación junta imágenes de tu lienzo y arma un video corto del proceso, útil para redes y portafolio.",
      ]),
      [
        {
          id: "record",
          say: "Empieza a grabar el proceso.",
          hint: "Botón de vista de la cápsula → «Grabar el proceso».",
          target: el("draw-record", "draw-hands"),
          done: () => useTimelapse.getState().recording,
        },
        {
          id: "ref",
          say: "Elige la capa «Líneas» y enciende «Referencia del relleno».",
          hint: "Toca «Líneas» en el panel de capas y después «Referencia del relleno».",
          target: '[data-testid="layer-act-reference"] | [data-testid="draw-layers"]',
          via: "right",
          done: (c) => !!layerOf(c, "Líneas")?.reference,
        },
        {
          id: "fill",
          say: "Elige la capa «Color», toma el bote y rellena el círculo y la casa.",
          hint: "Panel de capas → «Color»; cápsula → bote; toca dentro de cada figura. Elige antes un color que no sea negro.",
          target: el("draw-bucket", "draw-collapse"),
          done: (c) => c.app.histLabels.slice(c.baseHist + 1, c.app.histIndex + 1).includes("Bote de pintura"),
        },
        {
          id: "alpha",
          say: "Con «Color» elegida, enciende «Solo sobre lo pintado».",
          hint: "Panel de capas → «Solo sobre lo pintado».",
          target: '[data-testid="layer-act-alpha"] | [data-testid="draw-layers"]',
          via: "right",
          done: (c) => !!layerOf(c, "Color")?.alphaLock,
        },
        {
          id: "shade",
          say: "Cambia a un tono más oscuro y sombrea un lado de cada figura.",
          hint: "Vuelve al pincel (B) y elige el color en la cápsula. La sombra no se sale.",
          target: el("draw-brush", "draw-collapse"),
          done: strokes(2),
        },
        {
          id: "save",
          say: "Guarda el video del proceso.",
          hint: "Botón de vista de la cápsula → «Guardar video del proceso».",
          target: el("draw-save-video", "draw-hands"),
          manual: true,
          done: () => false,
        },
      ],
      ["Línea de referencia y color en capas distintas.", "Bloquea lo pintado para sombrear limpio."],
      inkAndColor,
    ),
  ],
};
