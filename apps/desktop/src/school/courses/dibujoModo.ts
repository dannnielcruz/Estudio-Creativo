import { addLayer, newRasterLayer, type StudioDocument } from "@estudio/document";
import type { Course, Lesson, Step, StepCtx, Theory } from "../types";
import { added, strokes } from "../checks";
import { withPicture } from "../practice";
import { createCanvas } from "../../render";
import { useApp } from "../../store";
import { useDraw } from "../../draw/drawStore";
import { useTimelapse } from "../../draw/timelapse";
import { useImportedBrushes } from "../../draw/abrBrushes";
import { useTransform } from "../../transformOps";
import { paper, practice, review, t } from "./dibujoBase";

/** El modo Dibujo: pinceles, capas, simetría, perspectiva, corrección de formas, relleno con referencia y video. */

const brush = () => {
  const o = useApp.getState().options;
  return JSON.stringify([o.brushTip, o.brushSize, o.brushHardness, o.brushSpacing, o.brushTexture, o.brushPressureOpacity]);
};
let brushBefore = "";
let mixBefore = 0;
let importedBefore = 0;
/** Cada lección empieza sin ayudas puestas, para que el paso de activarlas signifique algo. */
const reset = () => {
  if (useApp.getState().options.brushWet !== "none") useApp.getState().setOptions({ brushWet: "none" });
  brushBefore = brush();
  mixBefore = useApp.getState().options.brushMix;
  importedBefore = useImportedBrushes.getState().brushes.length;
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

/** Dos figuras pintadas en la capa «Dibujo», para seleccionar una y moverla sola. */
const twoShapes = (doc: StudioDocument): StudioDocument => {
  const c = createCanvas(doc.width, doc.height);
  const x = c.getContext("2d")!;
  x.fillStyle = "#e8743b";
  x.beginPath();
  x.arc(doc.width * 0.3, doc.height * 0.5, doc.height * 0.17, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = "#2f7fd1";
  x.fillRect(doc.width * 0.6, doc.height * 0.33, doc.height * 0.34, doc.height * 0.34);
  return withPicture(doc, "Dibujo", c);
};

const pintura = (testid: string) => `[data-testid="${testid}"] | [data-testid="draw-group-Pintura"] | ${el("draw-settings", "draw-brush")}`;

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
    lesson(
      "dm-humedos",
      "Acuarela y óleo",
      9,
      "Pintar con agua y con pasta, y mezclar colores en el lienzo.",
      t("La pintura se mueve", [
        "La acuarela se extiende y se funde con lo que sigue húmedo; el borde queda más oscuro. La humedad dura unos segundos.",
        "El óleo arrastra y mezcla la pintura que hay en la misma capa, no la de las capas de abajo.",
        "«Agua» y «Mezcla» deciden cuánto se mueve. Si el equipo no alcanza, la app usa una versión más ligera y avisa.",
      ]),
      [
        {
          id: "water",
          say: "Toca el número de tamaño y elige «Acuarela», en «Pintura».",
          hint: "Cápsula → número de tamaño → «Pintura» → «Acuarela».",
          target: pintura("draw-preset-acuarela-viva"),
          done: (c) => c.app.options.brushWet === "water",
        },
        trace("wash", "Pinta una mancha con dos trazos.", 2, "Trazos amplios; deja que se toquen."),
        trace("blend", "Cambia de color y pinta encima antes de que se seque.", 2, "El color se elige en la cápsula. Empieza dentro de la mancha y sal hacia fuera."),
        {
          id: "oil",
          say: "Ahora elige «Óleo».",
          hint: "Número de tamaño → «Pintura» → «Óleo».",
          target: pintura("draw-preset-oleo-vivo"),
          done: (c) => c.app.options.brushWet === "oil",
        },
        trace("drag", "Arrastra la pintura con dos trazos que crucen la mancha.", 2, "Empieza sobre un color y termina sobre otro."),
        {
          id: "mix",
          say: "Cambia «Mezcla» y prueba la diferencia.",
          hint: "En los ajustes del pincel, mueve «Mezcla»: poco deposita color, mucho lo arrastra.",
          target: `[data-slider="Mezcla"] | ${el("draw-settings", "draw-brush")}`,
          done: (c) => c.app.options.brushMix !== mixBefore,
        },
      ],
      ["Acuarela de claro a oscuro.", "Óleo para mezclar en el lienzo.", "Pinta en una capa aparte del dibujo de línea."],
    ),
    lesson(
      "dm-importar",
      "Importar desde Photoshop (.abr)",
      5,
      "Importar un archivo .abr y saber qué cambia al hacerlo.",
      t("Tus pinceles, en este equipo", [
        "Los archivos .abr de Photoshop se importan a la biblioteca, en el grupo «Importados».",
        "Se guardan en este equipo, no dentro del proyecto. Lo pintado sí viaja con el proyecto.",
        "No todo se puede reproducir: al importar, la app dice qué no queda igual.",
      ]),
      [
        {
          id: "import",
          say: "En los ajustes del pincel, abre «Importados» e importa un archivo .abr tuyo. Si no tienes uno, toca «Ya lo hice».",
          hint: "Número de tamaño → «Importados» → «Importar pinceles de Photoshop (.abr)».",
          target: `[data-testid="draw-import-abr"] | [data-testid="draw-group-Importados"] | ${el("draw-settings", "draw-brush")}`,
          done: () => useImportedBrushes.getState().brushes.length > importedBefore,
        },
        trace("try", "Elige uno y haz tres trazos para conocerlo.", 3, "Prueba con poca y mucha presión."),
        review("¿el pincel se parece a como lo usabas?; guarda los que sirvan con la estrella, en «Favoritos»."),
      ],
      ["Lee el aviso de lo que no queda igual.", "Guarda en Favoritos solo los que uses."],
    ),
    lesson(
      "dm-seleccion",
      "Mover y transformar solo una parte",
      7,
      "Seleccionar una figura y moverla, agrandarla o girarla sin tocar lo demás.",
      t("Primero eliges, después transformas", [
        "Corregir proporciones es parte de dibujar: no hace falta borrar y repetir.",
        "Con algo seleccionado, «Transformar» actúa solo sobre eso. Sin selección, sobre toda la capa.",
        "Agrandar mucho una parte pintada la suaviza: mejor corregir pronto y en pequeño.",
      ]),
      [
        {
          id: "tool",
          say: "Abre «Selección y mover» y elige «Lazo».",
          hint: "Botón de selección de la cápsula → «Lazo».",
          target: el("draw-lasso", "draw-select"),
          done: (c) => c.tool === "lasso",
        },
        {
          id: "select",
          say: "Rodea el círculo naranja.",
          hint: "Traza alrededor sin tocar el cuadrado azul.",
          done: (c) => !!(c.app.selection || c.app.selMask),
        },
        {
          id: "start",
          say: "Vuelve a abrir la selección y toca «Transformar lo seleccionado».",
          hint: "Botón de selección de la cápsula → «Transformar lo seleccionado».",
          target: el("draw-transform", "draw-select"),
          done: () => useTransform.getState().active,
        },
        {
          id: "apply",
          say: "Muévelo o cambia su tamaño y toca «Aplicar».",
          hint: "Arrastra dentro del marco para mover y desde las esquinas para el tamaño.",
          target: '[data-testid="draw-tf-apply"] | [data-testid="draw-select"]',
          done: (c) => c.app.histLabels.slice(c.baseHist + 1, c.app.histIndex + 1).includes("Transformar selección"),
        },
        {
          id: "clear",
          say: "Quita la selección.",
          hint: "Botón de selección de la cápsula → «Quitar selección».",
          done: (c) => !c.app.selection && !c.app.selMask,
        },
      ],
      ["Lazo para formas libres, rectángulo para bloques.", "Corrige proporciones antes de entintar."],
      twoShapes,
    ),
  ],
};
