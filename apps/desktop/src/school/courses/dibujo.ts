import { addLayer, newRasterLayer, type StudioDocument } from "@estudio/document";
import type { Course, Step, Theory } from "../types";
import { added, strokes, toolIs } from "../checks";
import { withPicture } from "../practice";
import { createCanvas } from "../../render";
import * as fig from "./figures";

/** Ruta de Dibujo, niveles 1 a 3: mano y línea, ver formas, volumen y luz. */

type Draw = (x: CanvasRenderingContext2D, w: number, h: number) => void;

/** Lienzo de práctica: una capa «Guía» tenue y encima una capa «Dibujo» vacía, ya elegida. */
const practice =
  (guide?: Draw) =>
  (doc: StudioDocument): StudioDocument => {
    let out = doc;
    if (guide) {
      const c = createCanvas(doc.width, doc.height);
      const x = c.getContext("2d")!;
      x.strokeStyle = "rgba(124,92,255,.45)";
      x.fillStyle = "rgba(124,92,255,.45)";
      x.lineWidth = 3;
      x.lineCap = "round";
      x.font = "22px sans-serif";
      guide(x, doc.width, doc.height);
      out = withPicture(out, "Guía (no la pintes)", c);
    }
    return addLayer(out, newRasterLayer(out, "Dibujo", null, { width: doc.width, height: doc.height }), null);
  };

const paper = (name: string) => ({ name: `Dibujo: ${name}`, width: 1200, height: 800, background: "#ffffff" });

const brushStep: Step = {
  id: "brush",
  say: "Elige el Pincel.",
  hint: "Barra izquierda → Pincel (tecla B). En tablet puedes usar además el botón «Dibujar» de arriba.",
  sayTouch: "Toca el Pincel.",
  touch: "Barra izquierda → Pincel. El botón «Dibujar» de arriba abre el lienzo a pantalla completa.",
  target: '[data-tool="brush"] | [data-testid="draw-brush"]',
  done: toolIs("brush"),
};

const draw = (id: string, say: string, n: number, hint: string, why?: string): Step => ({
  id,
  say,
  why,
  hint: `${hint} Si algo sale mal: deshacer (Ctrl/⌘ Z) y repite.`,
  touch: `${hint} Toque con dos dedos para deshacer.`,
  done: strokes(n),
});

/** Autoevaluación al final: el alumno compara con criterios concretos. */
const review = (criteria: string): Step => ({
  id: "review",
  say: `Revisa tu dibujo: ${criteria}`,
  hint: "No busques que sea perfecto. Elige una sola cosa para mejorar en la próxima repetición.",
  manual: true,
  done: () => false,
});

const t = (title: string, body: string[], extra: Partial<Theory> = {}): Theory => ({ title, body, ...extra });

export const dibujo1: Course = {
  id: "dibujo1",
  title: "Dibujo 1: la mano y la línea",
  space: "foto",
  level: "Principiante",
  blurb: "Empieza desde cero: cómo mover la mano, trazar líneas seguras y dibujar óvalos.",
  lessons: [
    {
      id: "dib-trazo",
      title: "Dibujar con todo el brazo",
      minutes: 6,
      space: "foto",
      goal: "Soltar la mano y trazar líneas largas de un solo movimiento.",
      theory: [
        t("Míralo paso a paso", [], { demo: "dib-trazo" }),
        t(
          "Dibujar es un movimiento, no un talento",
          [
            "Dibujar bien se entrena. Las primeras líneas salen temblorosas porque la mano avanza despacio y corrigiendo a cada paso.",
            "Mueve el codo y el hombro para las líneas largas; deja la muñeca para los detalles. Traza rápido y de una sola vez.",
          ],
          { figure: fig.figLines, tip: "Antes de cada línea, ensáyala en el aire dos veces sin tocar." },
        ),
        t("Calentar siempre", ["Cinco minutos de líneas y círculos antes de dibujar mejoran todo lo que viene después."]),
      ],
      project: paper("calentamiento"),
      setup: practice((x, w, h) => {
        for (let i = 0; i < 5; i++) {
          const y = h * (0.14 + i * 0.18);
          x.beginPath();
          x.arc(w * 0.1, y, 8, 0, 7);
          x.fill();
          x.beginPath();
          x.arc(w * 0.9, y, 8, 0, 7);
          x.fill();
        }
      }),
      steps: [
        brushStep,
        draw(
          "lines",
          "Une cada par de puntos con una línea, de un solo trazo (5 líneas).",
          5,
          "Mira el punto de llegada, no la punta del pincel.",
        ),
        draw("waves", "En los huecos, traza 3 líneas onduladas seguidas, sin parar.", 3, "Que el ritmo de las ondas sea parejo."),
        review("¿las líneas llegan al punto?, ¿son de un solo trazo o a trocitos?"),
      ],
      recap: ["Brazo para líneas largas, muñeca para detalles.", "Mira a dónde vas, no dónde estás."],
    },
    {
      id: "dib-ovalos",
      title: "Círculos y óvalos",
      minutes: 6,
      space: "foto",
      goal: "Trazar óvalos cerrados, la base de casi cualquier objeto y ser vivo.",
      theory: [
        t("Míralo paso a paso", [], { demo: "dib-ovalos" }),
        t(
          "El óvalo está en todas partes",
          [
            "Vasos, ruedas, cabezas, ojos y articulaciones son óvalos. Si los dominas, dibujas casi todo.",
            "Gira la mano en el aire dos vueltas, baja y traza una o dos vueltas más. No lo repases mil veces.",
          ],
          { figure: fig.figShapes },
        ),
      ],
      project: paper("óvalos"),
      setup: practice((x, w, h) => {
        for (let i = 0; i < 4; i++) x.strokeRect(w * (0.08 + i * 0.22), h * 0.2, w * 0.17, h * 0.22);
        for (let i = 0; i < 4; i++) x.strokeRect(w * (0.08 + i * 0.22), h * 0.58, w * 0.17, h * 0.22);
      }),
      steps: [
        brushStep,
        draw("circles", "Dibuja un círculo dentro de cada cuadro de arriba (4).", 4, "Que toque los cuatro lados."),
        draw(
          "flat",
          "En los cuadros de abajo, dibuja óvalos cada vez más aplastados (4).",
          4,
          "El primero casi círculo, el último casi una línea.",
        ),
        review("¿cierran donde empiezan?, ¿tocan los bordes sin salirse?"),
      ],
      recap: ["Ensaya en el aire y traza.", "Un óvalo aplastado representa un círculo visto de lado."],
    },
    {
      id: "dib-presion",
      title: "Grosor, presión e intención",
      minutes: 6,
      space: "foto",
      goal: "Usar el grosor de la línea para dar peso y profundidad.",
      theory: [
        t("Míralo paso a paso", [], { demo: "dib-presion" }),
        t(
          "La línea también habla",
          [
            "Una línea gruesa acerca o da peso; una fina aleja o sugiere. Un contorno que varía se ve vivo.",
            "Con S Pen o tableta gráfica, la presión cambia el grosor. Con ratón, cambia el tamaño del pincel antes de cada trazo.",
          ],
          { figure: fig.figPressure, tip: "Los atajos [ y ] cambian el tamaño del pincel." },
        ),
      ],
      project: paper("grosor"),
      setup: practice((x, w, h) => {
        x.beginPath();
        x.ellipse(w * 0.3, h * 0.5, 180, 180, 0, 0, 7);
        x.stroke();
        x.beginPath();
        x.ellipse(w * 0.72, h * 0.55, 160, 110, 0, 0, 7);
        x.stroke();
        x.fillText("Cerca: línea gruesa", w * 0.2, h * 0.85);
        x.fillText("Lejos: línea fina", w * 0.64, h * 0.85);
      }),
      steps: [
        brushStep,
        draw(
          "thick",
          "Repasa el círculo de la izquierda con línea gruesa.",
          1,
          "Sube el tamaño del pincel con ] o en la barra de opciones.",
        ),
        draw("thin", "Repasa el óvalo de la derecha con línea fina.", 1, "Baja el tamaño con [ ."),
        draw("vary", "Añade debajo de cada figura una sombra: gruesa donde toca el suelo.", 2, "Un par de trazos cortos bastan."),
        review("¿se siente que una figura está más cerca que la otra?"),
      ],
      recap: ["Grueso acerca, fino aleja.", "Variar el grosor da vida."],
    },
  ],
};

export const dibujo2: Course = {
  id: "dibujo2",
  title: "Dibujo 2: ver formas",
  space: "foto",
  level: "Principiante",
  blurb: "Aprende a mirar: convertir objetos en formas simples, medir y construir antes de detallar.",
  lessons: [
    {
      id: "dib-formas",
      title: "Todo son formas simples",
      minutes: 7,
      space: "foto",
      goal: "Descomponer un objeto en círculos, rectángulos y triángulos.",
      theory: [
        t("Míralo paso a paso", [], { demo: "dib-formas" }),
        t(
          "Mira formas, no nombres",
          [
            "Cuando piensas «una taza», dibujas tu idea de taza. Cuando ves un rectángulo y medio óvalo, dibujas lo que hay.",
            "Antes de trazar detalles, nombra las tres formas más grandes del objeto.",
          ],
          { figure: fig.figShapes },
        ),
      ],
      project: paper("formas"),
      setup: practice((x, w, h) => {
        x.fillText("Referencia: una taza y una casa", 60, 60);
        x.strokeRect(w * 0.12, h * 0.35, 220, 260);
        x.beginPath();
        x.ellipse(w * 0.12 + 110, h * 0.35, 110, 28, 0, 0, 7);
        x.stroke();
        x.beginPath();
        x.arc(w * 0.12 + 230, h * 0.52, 62, -1.4, 1.4);
        x.stroke();
        x.strokeRect(w * 0.62, h * 0.48, 260, 200);
        x.beginPath();
        x.moveTo(w * 0.62 - 20, h * 0.48);
        x.lineTo(w * 0.62 + 130, h * 0.22);
        x.lineTo(w * 0.62 + 280, h * 0.48);
        x.closePath();
        x.stroke();
      }),
      steps: [
        brushStep,
        draw("cup", "Repasa las formas de la taza, una por una.", 4, "Primero el cuerpo, luego la boca, el asa y la base."),
        draw("house", "Repasa las formas de la casa: cuadrado y triángulo.", 3, "Empieza por la forma más grande."),
        draw("own", "En el espacio libre, inventa un objeto usando tres formas.", 3, "Un cohete, una lámpara, un robot."),
        review("¿puedes nombrar las formas de tu objeto?"),
      ],
      recap: ["Primero las formas grandes.", "Los detalles van al final."],
    },
    {
      id: "dib-proporcion",
      title: "Proporción y medida",
      minutes: 8,
      space: "foto",
      goal: "Comparar tamaños con una unidad para que las partes encajen.",
      theory: [
        t("Míralo paso a paso", [], { demo: "dib-proporcion" }),
        t(
          "Mide con una unidad",
          [
            "Elige una parte del objeto (la altura de la cabeza, el ancho de una ventana) y cuenta cuántas veces cabe en el resto.",
            "Comprueba también alineaciones: ¿qué queda justo debajo de qué? Las verticales imaginarias son tu regla.",
          ],
          { figure: fig.figProportion, tip: "Voltea el lienzo (Imagen → Voltear) para descubrir errores que ya no ves." },
        ),
      ],
      project: paper("proporción"),
      setup: practice((x, w, h) => {
        const u = 90;
        x.strokeRect(w * 0.15, h * 0.2, u, u);
        x.fillText("1 unidad", w * 0.15, h * 0.2 - 12);
        x.strokeRect(w * 0.15, h * 0.2 + u, u * 2, u * 3);
        x.fillText("2 de ancho × 3 de alto", w * 0.15, h * 0.2 + u * 4 + 36);
      }),
      steps: [
        brushStep,
        draw("unit", "A la derecha, dibuja tu propia unidad: un cuadrado pequeño.", 4, "Cuatro lados, cuatro trazos."),
        draw(
          "copy",
          "Copia la figura de la izquierda usando tu unidad (2 de ancho × 3 de alto).",
          4,
          "Marca primero los puntos de las esquinas.",
        ),
        {
          id: "rulers",
          say: "Activa las reglas y compara tus medidas.",
          hint: "Vista → Mostrar reglas y guías.",
          via: "menu",
          sayTouch: "Activa las reglas: ☰ → Vista → Mostrar reglas y guías.",
          touch: "☰ → Vista.",
          manual: true,
          done: () => false,
        },
        review("¿el ancho es el doble de la unidad?, ¿los lados son paralelos?"),
      ],
      recap: ["Una unidad repetida mantiene la proporción.", "Las alineaciones ayudan a ubicar."],
    },
    {
      id: "dib-negativo",
      title: "Construcción y espacio negativo",
      minutes: 8,
      space: "foto",
      goal: "Construir con masas simples y observar el hueco que rodea la forma.",
      theory: [
        t("Míralo paso a paso", [], { demo: "dib-negativo" }),
        t(
          "Primero la estructura",
          [
            "Dibuja suave las masas grandes, ajústalas y solo entonces define el contorno. La estructura se puede borrar; un contorno mal puesto obliga a empezar de cero.",
          ],
          { figure: fig.figConstruction },
        ),
        t(
          "El hueco también es forma",
          ["Si miras el espacio entre las patas de una silla, tu cerebro deja de adivinar y copia lo que ve."],
          { figure: fig.figNegative },
        ),
      ],
      project: paper("construcción"),
      setup: practice((x, w, h) => {
        x.fillText("Silueta: dibuja primero las masas", 60, 60);
        x.beginPath();
        x.arc(w * 0.3, h * 0.3, 80, 0, 7);
        x.stroke();
        x.beginPath();
        x.ellipse(w * 0.3, h * 0.62, 120, 140, 0, 0, 7);
        x.stroke();
      }),
      steps: [
        {
          id: "layer",
          say: "Crea una capa nueva para el contorno final.",
          hint: "Panel de capas → botón de capa nueva.",
          via: "right",
          sayTouch: "Abre las capas y crea una capa nueva.",
          touch: "Abre el panel derecho → Capas → capa nueva.",
          done: added("raster"),
        },
        brushStep,
        draw(
          "contour",
          "Encima de las masas, traza el contorno de un pájaro o un gato.",
          5,
          "La bola de arriba es la cabeza; la de abajo, el cuerpo.",
        ),
        {
          id: "hide",
          say: "Oculta la guía y mira solo tu contorno.",
          hint: "Toca el ojo de la capa «Guía».",
          via: "right",
          done: (c) => c.doc.layers.some((l) => l.name.startsWith("Guía") && !l.visible),
        },
        review("¿se reconoce el animal sin las guías?"),
      ],
      recap: ["Masas suaves primero.", "El espacio negativo te obliga a mirar."],
    },
  ],
};

export const dibujo3: Course = {
  id: "dibujo3",
  title: "Dibujo 3: volumen y luz",
  space: "foto",
  level: "Intermedio",
  blurb: "Haz que las formas parezcan sólidas: cubos, cilindros, esferas, valores y sombras.",
  lessons: [
    {
      id: "dib-solidos",
      title: "Cubo, cilindro y esfera",
      minutes: 9,
      space: "foto",
      goal: "Dar volumen a las formas planas.",
      theory: [
        t("Míralo paso a paso", [], { demo: "dib-solidos" }),
        t(
          "De plano a sólido",
          [
            "Un cubo se arma con dos cuadrados desplazados unidos por aristas. Un cilindro, con dos óvalos y dos lados rectos. Una esfera se sugiere con líneas que rodean su superficie.",
            "Dibuja también las caras ocultas al practicar: aprendes cómo está construido el objeto.",
          ],
          { figure: fig.figSolids },
        ),
      ],
      project: paper("sólidos"),
      setup: practice((x, w, h) => {
        x.strokeRect(w * 0.1, h * 0.38, 160, 160);
        x.fillText("cubo", w * 0.1, h * 0.38 - 90);
        x.beginPath();
        x.ellipse(w * 0.45, h * 0.35, 90, 28, 0, 0, 7);
        x.stroke();
        x.fillText("cilindro", w * 0.4, h * 0.18);
        x.beginPath();
        x.arc(w * 0.78, h * 0.5, 110, 0, 7);
        x.stroke();
        x.fillText("esfera", w * 0.74, h * 0.18);
      }),
      steps: [
        brushStep,
        draw(
          "cube",
          "Convierte el cuadrado en cubo: un segundo cuadrado desplazado y 4 aristas.",
          8,
          "Las aristas van paralelas entre sí.",
        ),
        draw("cyl", "Completa el cilindro: dos lados y el óvalo de abajo.", 3, "El óvalo de abajo es igual al de arriba."),
        draw("sphere", "Dale volumen a la esfera con 2 óvalos que la rodeen.", 2, "Uno horizontal y uno vertical."),
        review("¿se leen como objetos con volumen?"),
      ],
      recap: ["Los óvalos definen la curva de un sólido.", "Las aristas paralelas dan coherencia."],
    },
    {
      id: "dib-luz",
      title: "Luz y cinco valores",
      minutes: 10,
      space: "foto",
      goal: "Sombrear una esfera con una sola fuente de luz.",
      theory: [
        t("Míralo paso a paso", [], { demo: "dib-luz" }),
        t(
          "Valor antes que color",
          ["El valor es qué tan claro u oscuro es algo. Si los valores están bien, el dibujo funciona aunque el color cambie."],
          { figure: fig.figValues },
        ),
        t(
          "Una sola luz",
          [
            "Decide de dónde viene. El lado opuesto es la sombra propia; el objeto proyecta otra sombra sobre el suelo, más oscura junto a la base.",
          ],
          { figure: fig.figLight, tip: "Con el pincel en opacidad baja puedes construir el valor capa a capa." },
        ),
      ],
      project: paper("luz"),
      setup: practice((x, w, h) => {
        x.beginPath();
        x.arc(w * 0.5, h * 0.45, 190, 0, 7);
        x.stroke();
        x.beginPath();
        x.arc(w * 0.18, h * 0.14, 30, 0, 7);
        x.fill();
        x.fillText("La luz viene de aquí", w * 0.12, h * 0.26);
        for (let i = 0; i < 5; i++) x.strokeRect(w * 0.08 + i * 80, h * 0.84, 80, 70);
      }),
      steps: [
        brushStep,
        draw("scale", "Rellena los cinco cuadros de abajo, de claro a oscuro.", 5, "Cambia la opacidad del pincel o repasa más veces."),
        draw("core", "Sombrea el lado de la esfera opuesto a la luz.", 3, "Sigue la curva de la esfera con tus trazos."),
        draw(
          "cast",
          "Pinta la sombra proyectada debajo, más oscura junto a la base.",
          2,
          "Es un óvalo aplastado, hacia el lado contrario a la luz.",
        ),
        review("¿se distinguen al menos tres valores y se sabe de dónde viene la luz?"),
      ],
      recap: ["Una fuente de luz, decidida antes de sombrear.", "Sombra propia y proyectada son distintas."],
    },
    {
      id: "dib-bodegon",
      title: "Proyecto: tu primer bodegón",
      minutes: 20,
      space: "foto",
      goal: "Juntar línea, formas, proporción y luz en un dibujo completo.",
      theory: [
        t("Míralo paso a paso", [], { demo: "dib-bodegon" }),
        t(
          "Un orden para cualquier dibujo",
          [
            "1. Miniaturas: prueba tres acomodos. 2. Masas y proporción. 3. Contorno. 4. Valores. 5. Acentos: lo más oscuro y lo más claro.",
            "Elige tres objetos reales de tu casa y ponlos cerca de una lámpara.",
          ],
          { figure: fig.figLight },
        ),
      ],
      project: paper("bodegón"),
      setup: practice((x, w, h) => {
        x.fillText("Miniaturas", 40, 40);
        for (let i = 0; i < 3; i++) x.strokeRect(40 + i * 190, 60, 170, 120);
        x.fillText("Dibujo final", 40, h * 0.34);
        x.strokeRect(40, h * 0.36, w - 80, h * 0.6);
      }),
      steps: [
        brushStep,
        draw("thumbs", "Haz tres miniaturas rápidas con distinta colocación.", 6, "Un minuto cada una, solo formas."),
        draw(
          "shapes",
          "En el recuadro grande, construye los tres objetos con formas simples.",
          6,
          "Comprueba proporciones antes de seguir.",
        ),
        {
          id: "shade",
          say: "Crea una capa nueva para las sombras.",
          hint: "Panel de capas → capa nueva.",
          via: "right",
          done: added("raster"),
        },
        draw("values", "Sombrea con una sola fuente de luz.", 5, "Primero las sombras grandes, después los detalles."),
        {
          id: "save",
          say: "Guarda tu proyecto: será la primera pieza de tu portafolio.",
          hint: "Ctrl/⌘ S, o Archivo → Guardar.",
          via: "menu",
          sayTouch: "Guarda desde ☰ → Guardar.",
          manual: true,
          done: () => false,
        },
      ],
      recap: ["Miniaturas antes del dibujo grande.", "Guarda tus trabajos: se ve tu progreso."],
    },
  ],
};
