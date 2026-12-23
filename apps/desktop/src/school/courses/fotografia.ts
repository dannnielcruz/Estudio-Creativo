import type { Course, Lesson, Step, Theory } from "../types";
import { changed } from "../checks";
import { withFlaw, withPhoto, withSunset } from "../practice";
import noche from "../assets/noche.jpg?inline";
import { useDevelop } from "../../developStore";
import { defaultAdjustments, type NumericAdjustment, type StudioDocument } from "@estudio/document";
import { creditLine } from "../assets/credits";
import mirecki from "../assets/ventana-mirecki.jpg";
import dou from "../assets/ventana-dou.jpg";

const figure = (src: string, alt: string, file: string) =>
  `<figure><img src="${src}" alt="${alt}"/><figcaption>${creditLine(file)}</figcaption></figure>`;

type Set = (doc: StudioDocument) => StudioDocument;

/** Paso: mover un deslizador de Revelado en la dirección pedida (0 = cualquiera). */
const slide = (id: string, key: NumericAdjustment, dir: -1 | 0 | 1, say: string, where: string): Step => ({
  id,
  say,
  hint: where,
  touch: where,
  via: "right",
  done: changed((n, w) => {
    if (n.kind !== "raster" || w.kind !== "raster") return false;
    const d = (n.adjustments ?? defaultAdjustments())[key] - (w.adjustments ?? defaultAdjustments())[key];
    return dir === 0 ? d !== 0 : d * dir > 0;
  }),
});

const look = (id: string, say: string, hint: string): Step => ({ id, say, hint, via: "right", manual: true, done: () => false });

const t = (title: string, ...body: string[]): Theory => ({ title, body });

const lesson = (
  id: string,
  title: string,
  minutes: number,
  goal: string,
  theory: Theory[],
  setup: Set,
  steps: Step[],
  recap: string[],
  extra: Partial<Lesson> = {},
): Lesson => ({
  id,
  title,
  minutes,
  goal,
  space: "revelado",
  theory: [{ title: "Míralo paso a paso", body: [], demo: id }, ...theory],
  project: { name: `Práctica: ${title.toLowerCase()}`, width: 1200, height: 800, background: "#ffffff" },
  setup,
  steps,
  recap,
  ...extra,
});

const flat = withSunset("Foto apagada", true);
const sim = (title: string, tip: string, ...body: string[]): Theory => ({ title, body, tip, sim: "exposure" });

let presetsBefore = 0;

/** Ruta de Fotografía, nivel 1: fundamentos de exposición. */
export const fotografia1: Course = {
  id: "fotografia1",
  title: "Fotografía 1: la exposición",
  space: "revelado",
  level: "Principiante",
  blurb: "Apertura, velocidad e ISO: qué hace cada uno y cómo se compensan.",
  lessons: [
    {
      id: "fot-exposicion",
      title: "El triángulo de exposición",
      minutes: 10,
      space: "revelado",
      goal: "Entender qué cambia cada control de la cámara y rescatar una foto mal expuesta.",
      theory: [
        { title: "Míralo paso a paso", body: [], demo: "fot-exposicion" },
        {
          title: "Tres controles, una sola luz",
          body: [
            "La exposición es cuánta luz llega al sensor. La apertura es el tamaño del hueco, la velocidad es cuánto tiempo entra y el ISO es cuánto se amplifica.",
            "Cada paso dobla o reduce a la mitad la luz. Si abres un paso y acortas el tiempo otro, la foto queda igual de clara, pero cambia el fondo o el movimiento.",
          ],
          sim: "exposure",
          tip: "Prueba: deja la exposición en 0 EV con el fondo muy desenfocado. Luego, con la pelota congelada.",
        },
      ],
      project: { name: "Práctica: exposición", width: 1200, height: 800, background: "#ffffff" },
      setup: withSunset("Foto subexpuesta", true),
      steps: [
        {
          id: "exp",
          say: "La foto quedó apagada: sube la «Exposición».",
          hint: "Panel derecho → «Luz» → «Exposición» hacia la derecha.",
          via: "right",
          touch: "Panel derecho → «Luz» → «Exposición».",
          done: changed(
            (n, w) => n.kind === "raster" && w.kind === "raster" && (n.adjustments?.exposure ?? 0) > (w.adjustments?.exposure ?? 0),
          ),
        },
        {
          id: "shadows",
          say: "Recupera detalle en las «Sombras».",
          hint: "En «Luz», sube «Sombras».",
          via: "right",
          touch: "Panel derecho → «Luz» → «Sombras».",
          done: changed(
            (n, w) => n.kind === "raster" && w.kind === "raster" && (n.adjustments?.shadows ?? 0) > (w.adjustments?.shadows ?? 0),
          ),
        },
        {
          id: "histogram",
          say: "Mira el histograma: ¿hay píxeles pegados a algún borde?",
          hint: "Si la montaña toca el borde izquierdo faltan sombras; el derecho, luces quemadas.",
          via: "right",
          touch: "Panel derecho → «Histograma».",
          manual: true,
          done: () => false,
        },
      ],
      recap: ["Apertura, velocidad e ISO reparten la misma luz.", "Cada uno cobra un precio distinto: fondo, movimiento o ruido."],
    },
    lesson(
      "fot-apertura",
      "Apertura y profundidad de campo",
      8,
      "Decidir cuánto del fondo sale nítido.",
      [
        sim(
          "El número f funciona al revés",
          "Lleva la apertura a f/1.8 y compensa con la velocidad.",
          "f/1.8 es un hueco grande: entra mucha luz y el fondo se desenfoca. f/16 es pequeño: entra poca y casi todo queda nítido.",
          "La profundidad de campo también crece al alejarte del sujeto y al usar focales cortas.",
        ),
      ],
      withSunset("Paisaje", false),
      [
        slide("tex", "clarity", -1, "Imita un fondo suave: baja la «Claridad».", "Panel derecho → «Claridad» hacia la izquierda."),
        look(
          "think",
          "Para un retrato y para un paisaje, ¿qué número f usarías en cada uno?",
          "Retrato: f/1.8 a f/2.8. Paisaje: f/8 a f/11.",
        ),
        look(
          "portrait",
          "Compara con la demostración: ¿en cuál de las tres la persona se separa más del fondo?",
          "La de f/1.8: el fondo se desenfoca.",
        ),
      ],
      ["Número f pequeño: hueco grande y fondo borroso.", "Número f grande: más nitidez y menos luz."],
    ),
    lesson(
      "fot-velocidad",
      "Velocidad y movimiento",
      8,
      "Congelar o mostrar el movimiento.",
      [
        sim(
          "Cuánto tiempo entra la luz",
          "Prueba 1/15 s y observa la pelota.",
          "1/1000 s congela un salto. 1/30 s ya puede mostrar movimiento. Más lento que 1/60 s, apoya la cámara.",
          "Regla útil a pulso: usa al menos 1 dividido entre la distancia focal (con 100 mm, 1/100 s).",
        ),
      ],
      withSunset("Mar al atardecer", false),
      [
        look(
          "sea",
          "Piensa en el agua de esta foto: ¿la querrías congelada o sedosa?",
          "Sedosa: velocidad lenta y trípode. Congelada: rápida.",
        ),
        slide("tex", "texture", -1, "Suaviza el agua bajando «Textura».", "Panel derecho → «Textura» hacia la izquierda."),
        look("safe", "Si usas un lente de 100 mm a pulso, ¿qué velocidad mínima elegirías?", "1/100 s o más rápida."),
      ],
      ["Velocidad alta congela; baja dibuja el movimiento.", "A pulso, vigila la trepidación."],
    ),
    lesson(
      "fot-iso",
      "ISO y ruido",
      8,
      "Reconocer el ruido y reducirlo sin borrar la foto.",
      [
        sim(
          "Amplificar tiene un costo",
          "Sube el ISO a 6400 y mira el grano.",
          "El ISO no mete más luz: amplifica la señal, y con ella el ruido.",
          "Usa el más bajo que te permita la apertura y la velocidad que necesitas.",
        ),
      ],
      withPhoto("Calle de noche", noche, 1600, 1201),
      [
        slide("den", "denoise", 1, "Sube «Reducir ruido».", "Panel derecho → «Reducir ruido» hacia la derecha."),
        slide("sh", "sharpen", 1, "Devuelve un poco de nitidez con «Enfoque».", "Panel derecho → «Enfoque» hacia la derecha."),
        look(
          "zoom",
          "Acerca el zoom y compara con «Antes»: ¿perdiste detalle al limpiar el grano?",
          "Si la imagen se ve plástica, baja «Reducir ruido».",
        ),
      ],
      ["ISO alto trae ruido.", "Reducir ruido y enfocar se compensan: poco de cada uno."],
      { project: { name: "Práctica: ISO y ruido", width: 1200, height: 901, background: "#000000" } },
    ),
    lesson(
      "fot-focal",
      "Distancia focal y perspectiva",
      7,
      "Elegir focal según lo que quieres contar.",
      [
        t(
          "La distancia cambia la cara; la focal, cuánto entra",
          "Lo que deforma un retrato es estar muy cerca. Con una focal larga te alejas y los rasgos se ven proporcionados.",
          "16 a 35 mm: paisaje e interiores. 50 mm: calle y diario. 85 a 135 mm: retrato. 200 mm o más: deporte y fauna.",
        ),
      ],
      withSunset("Paisaje angular", false),
      [
        slide("lens", "lensDistortion", 0, "Corrige la curvatura del lente con «Distorsión».", "Panel derecho → «Lente» → «Distorsión»."),
        look(
          "close",
          "Con tu teléfono, fotografía un rostro de cerca y luego de lejos con zoom. Compara la nariz.",
          "De cerca se agranda; de lejos se ve proporcionada.",
        ),
        look("choose", "¿Qué focal usarías para un retrato y para un cuarto pequeño?", "Retrato: 85 mm. Cuarto: 16 a 35 mm."),
      ],
      ["Gran angular: espacio y deformación de cerca.", "Teleobjetivo: acerca y comprime."],
    ),
    lesson(
      "fot-balance",
      "Balance de blancos",
      6,
      "Quitar un tinte de color no deseado.",
      [
        t(
          "La luz tiene color",
          "La sombra es azulada, un foco es anaranjado y muchos tubos son verdosos. El ojo lo compensa; la cámara a veces no.",
          "Temperatura va de azul a amarillo. Matiz, de verde a magenta.",
        ),
      ],
      withFlaw("Foto azulada", "azul"),
      [
        slide("temp", "temperature", 1, "La foto está fría: sube la «Temperatura».", "Panel derecho → «Temperatura» hacia la derecha."),
        slide("tint", "tint", 0, "Afina con el «Matiz».", "Panel derecho → «Matiz»."),
        look("white", "Compara con «Antes»: ¿el sol se ve cálido y el cielo natural?", "Usa «Antes» o «Dividido» en la barra de arriba."),
      ],
      ["Primero el balance, después el estilo."],
    ),
    lesson(
      "fot-histograma",
      "Leer el histograma",
      6,
      "Detectar luces quemadas y sombras cerradas sin fiarte de la pantalla.",
      [t("Una gráfica de la luz", "El brillo de tu pantalla engaña; el histograma no. Mira sobre todo los dos extremos.")],
      withFlaw("Foto lavada", "quemada"),
      [
        slide("hi", "highlights", -1, "Recupera el cielo: baja «Luces».", "Panel derecho → «Luces» hacia la izquierda."),
        slide("bl", "blacks", -1, "Devuelve fondo a las sombras: baja «Negros».", "Panel derecho → «Negros» hacia la izquierda."),
        look("see", "Mira el histograma: ¿se despegó del borde derecho?", "Panel derecho → «Histograma»."),
      ],
      ["Extremos pegados significan detalle perdido.", "La forma ideal depende de la escena."],
    ),
  ],
};

/** Nivel 2: mirar y componer. */
export const fotografia2: Course = {
  id: "fotografia2",
  title: "Fotografía 2: componer",
  space: "revelado",
  level: "Principiante",
  blurb: "Dónde poner las cosas, de dónde viene la luz y qué dejar fuera.",
  lessons: [
    lesson(
      "fot-composicion",
      "Tercios, líneas y marcos",
      8,
      "Reencuadrar una foto con una intención.",
      [
        t(
          "Antes de disparar",
          "Pregúntate qué es lo principal. Todo lo que no ayude, fuera.",
          "Recursos: tercios, líneas que llevan la mirada, marcos naturales, repetición, simetría y espacio vacío.",
        ),
      ],
      withSunset("Atardecer", false),
      [
        {
          id: "crop",
          say: "Guía la mirada hacia el sol con el «Viñeteado».",
          hint: "Panel derecho → «Efectos» → «Viñeteado».",
          via: "right",
          done: changed(
            (n, w) => n.kind === "raster" && w.kind === "raster" && (n.adjustments?.vignette ?? 0) !== (w.adjustments?.vignette ?? 0),
          ),
        },
        look(
          "try",
          "Con tu cámara o teléfono: haz el mismo sujeto centrado y en un tercio, y compara.",
          "No hay respuesta única: elige la que cuente mejor tu idea.",
        ),
        look("remove", "Nombra algo que quitarías del encuadre y por qué.", "Todo lo que no ayude a lo principal compite con ello."),
      ],
      ["Los tercios son un punto de partida, no una ley.", "Quitar suele mejorar."],
    ),
    lesson(
      "fot-luz",
      "La luz: dirección, dureza y hora",
      8,
      "Reconocer la luz y usarla.",
      [
        t(
          "Dura o suave",
          "Una fuente pequeña (sol de mediodía, flash directo) da sombras marcadas. Una grande (ventana, cielo nublado) las suaviza.",
          "Antes de mover tu cámara, mueve a la persona respecto a la luz.",
        ),
        {
          title: "Junto a la ventana",
          body: ["Mira de qué lado entra la luz, qué parte de la cara queda en sombra y qué tan suave es el paso entre ambas."],
          figure:
            figure(mirecki, "Mujer en la ventana, de Mirecki", "ventana-mirecki.jpg") +
            figure(dou, "Anciana en una ventana, de Dou", "ventana-dou.jpg"),
        },
      ],
      flat,
      [
        slide("temp", "temperature", 1, "Lleva la escena a la hora dorada: sube «Temperatura».", "Panel derecho → «Temperatura»."),
        slide("con", "contrast", 1, "Endurece la luz subiendo «Contraste».", "Panel derecho → «Contraste»."),
        slide("sha", "shadows", 1, "Ahora suavízala levantando «Sombras».", "Panel derecho → «Sombras»."),
      ],
      ["La dirección da volumen; el tamaño de la fuente, suavidad."],
    ),
    lesson(
      "fot-encuadre",
      "Enderezar y recortar",
      7,
      "Limpiar el encuadre sin perder calidad de más.",
      [
        t(
          "Recortar es componer otra vez",
          "Cada recorte quita píxeles: intenta encuadrar bien desde la toma y usa el recorte para afinar.",
        ),
      ],
      withFlaw("Horizonte torcido", "torcida"),
      [
        {
          id: "crop",
          space: "foto",
          say: "Elige «Recortar» (C), escribe 6 en «Enderezar», marca el área y aplica.",
          hint: "Barra de herramientas → Recortar. El campo «Enderezar» está en la barra de opciones.",
          touch: "Herramienta Recortar → campo «Enderezar» → arrastra el área y aplica.",
          done: (c) => c.doc.width !== c.base.width || c.doc.height !== c.base.height,
        },
        {
          id: "level",
          say: "¿Quedó derecho el horizonte? Ajusta si hace falta.",
          hint: "Deshaz y repite con otro valor en «Enderezar».",
          manual: true,
          done: () => false,
        },
        look("edges", "Revisa los bordes: ¿algo quedó cortado a la mitad?", "Recorta completo o deja fuera del todo."),
      ],
      ["Horizonte derecho salvo que inclinarlo sea la idea.", "Recorta con un motivo."],
      { space: "foto" },
    ),
  ],
};

/** Nivel 4: estilo propio y oficio. */
export const fotografia4: Course = {
  id: "fotografia4",
  title: "Fotografía 4: estilo y oficio",
  space: "revelado",
  level: "Intermedio",
  blurb: "Tu propio preajuste, una serie coherente y la entrega.",
  lessons: [
    lesson(
      "fot-detalle",
      "Detalle: claridad, textura y enfoque",
      7,
      "Dar nitidez sin estropear la foto.",
      [t("Poco y al final", "Claridad actúa en formas medianas, textura en detalle fino y enfoque en bordes. Revisa con zoom al 100 %.")],
      withFlaw("Foto con ruido", "ruido"),
      [
        slide("den", "denoise", 1, "Reduce el ruido.", "Panel derecho → «Reducir ruido»."),
        slide("cla", "clarity", 1, "Sube un poco la «Claridad».", "Panel derecho → «Claridad»."),
        slide("tex", "texture", 1, "Y un poco la «Textura».", "Panel derecho → «Textura»."),
      ],
      ["Menos es más: compara con «Antes»."],
    ),
    lesson(
      "fot-estilo",
      "Crea tu propio preajuste",
      10,
      "Guardar un estilo que puedas repetir.",
      [t("Corregir y luego estilizar", "Un preajuste guarda tus decisiones de color y tono. Ajusta la exposición de cada foto aparte.")],
      flat,
      [
        slide("exp", "exposure", 0, "Corrige la «Exposición».", "Panel derecho → «Luz» → «Exposición»."),
        slide("temp", "temperature", 0, "Elige la temperatura de tu estilo.", "Panel derecho → «Temperatura»."),
        slide("vib", "vibrance", 0, "Decide la «Viveza».", "Panel derecho → «Viveza»."),
        {
          id: "save",
          say: "Guárdalo como preajuste con un nombre tuyo.",
          hint: "Panel derecho → «Preajustes»: escribe un nombre y pulsa Guardar.",
          via: "right",
          done: () => useDevelop.getState().presets.length > presetsBefore,
        },
      ],
      ["Un preajuste es un punto de partida, no el final."],
      { after: () => void (presetsBefore = useDevelop.getState().presets.length) },
    ),
    lesson(
      "fot-serie",
      "Proyecto: tu serie",
      30,
      "Entregar de 5 a 8 fotos tuyas con un mismo estilo.",
      [
        t(
          "El encargo",
          "Elige un tema cercano (tu calle, una persona, un oficio). Haz al menos 30 fotos, selecciona de 5 a 8 y revélalas con tu preajuste.",
          "Usa el catálogo de Revelado para calificar y marcar, y exporta cada foto.",
        ),
      ],
      withSunset("Foto de muestra", false),
      [
        look("import", "Importa tus fotos al catálogo de Revelado.", "Panel de catálogo en Revelado: importa una carpeta o archivos."),
        look("rate", "Califica con estrellas y quédate con las mejores.", "Usa las estrellas y las banderas del catálogo."),
        look("apply", "Aplica tu preajuste y ajusta cada foto.", "Panel derecho → «Preajustes»."),
        look(
          "check",
          "Revisa: ¿mismo color y mismo carácter?, ¿ninguna repetida?, ¿el orden cuenta algo?",
          "Si dudas de una foto, quítala.",
        ),
        look("export", "Exporta la serie y guárdala en tu portafolio.", "Botón «Exportar»."),
      ],
      ["Una serie vale por su coherencia."],
    ),
  ],
};
