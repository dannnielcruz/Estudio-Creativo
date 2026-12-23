import type { Course, Lesson, Step, StepCtx, Theory } from "../types";
import { added } from "../checks";
import type { StudioDocument } from "@estudio/document";

/** Ruta de UX/UI, portafolio y pensamiento creativo. */

const nodes = (d: StudioDocument) => Object.values(d.ui?.nodes ?? {});
const grew = (type: string) => (c: StepCtx) =>
  nodes(c.doc).filter((n) => n.type === type).length > nodes(c.base).filter((n) => n.type === type).length;

const node = (id: string, say: string, hint: string, type: "frame" | "rect" | "text"): Step => ({
  id,
  say,
  hint,
  touch: hint,
  target: `[data-tool="${type}"]`,
  done: grew(type),
});
const look = (id: string, say: string, hint: string): Step => ({ id, say, hint, manual: true, done: () => false });
const t = (title: string, ...body: string[]): Theory => ({ title, body });

type Space = Lesson["space"];
const lesson = (
  space: Space,
  id: string,
  title: string,
  minutes: number,
  goal: string,
  theory: Theory[],
  steps: Step[],
  recap: string[],
): Lesson => ({
  id,
  title,
  minutes,
  goal,
  space,
  theory: [{ title: "Míralo paso a paso", body: [], demo: id }, ...theory],
  project: { name: `Práctica: ${title.toLowerCase()}`, width: 1200, height: 800, background: "#ffffff" },
  steps,
  recap,
});

export const ux1: Course = {
  id: "ux1",
  title: "UX 1: entender",
  space: "ui",
  level: "Principiante",
  blurb: "Antes de dibujar pantallas: quién la usa, qué necesita y qué camino sigue.",
  lessons: [
    lesson(
      "ui",
      "ux-usuario",
      "Usuario y problema",
      10,
      "Escribir qué problema resuelves y para quién.",
      [
        t(
          "Diseñar es resolver",
          "Una pantalla bonita que no resuelve nada no sirve. Empieza por una frase: «Persona que necesita algo porque algo».",
          "Pregunta por lo que hizo la última vez, no por lo que haría: la memoria de hechos engaña menos que las intenciones.",
        ),
      ],
      [
        node("frame", "Dibuja un frame para tu ficha de problema.", "Pulsa F y arrastra en el lienzo.", "frame"),
        node("who", "Escribe quién es la persona y qué necesita.", "Pulsa T dentro del frame.", "text"),
        look("ask", "Escribe tres preguntas para entrevistarla, sobre hechos pasados.", "Ejemplo: «Cuéntame la última vez que…»."),
      ],
      ["Un problema claro vale más que diez pantallas.", "Escucha hechos, no opiniones."],
    ),
    lesson(
      "ui",
      "ux-flujo",
      "Flujo y arquitectura",
      10,
      "Trazar el camino desde que llega hasta que consigue lo que quería.",
      [t("El camino antes que la pantalla", "Lista los pasos. Cada paso que puedas quitar es una oportunidad menos de abandonar.")],
      [
        node("s1", "Dibuja la primera pantalla del flujo.", "Pulsa F.", "frame"),
        node("s2", "Dibuja la segunda, al lado.", "Pulsa F otra vez.", "frame"),
        node("btn", "Pon en la primera el botón que lleva a la segunda.", "Pulsa R.", "rect"),
        look("count", "Cuenta los pasos hasta la meta: ¿sobra alguno?", "Menos pasos, menos abandono."),
      ],
      ["Diseña recorridos, no pantallas sueltas."],
    ),
  ],
};

export const ux2: Course = {
  id: "ux2",
  title: "UX 2: diseñar",
  space: "ui",
  level: "Intermedio",
  blurb: "Tipos de sitio, retícula, jerarquía y accesibilidad.",
  lessons: [
    lesson(
      "ui",
      "ux-tipos",
      "Tipos de sitio y su estructura",
      10,
      "Elegir la estructura según el objetivo.",
      [
        t(
          "Cada sitio pide un orden",
          "Landing: una sola acción. Corporativo: confianza y secciones. Tienda: buscar, ver y pagar. Blog: leer. Portafolio: mostrar trabajo. App web y panel: hacer tareas y ver datos.",
        ),
      ],
      [
        node("page", "Dibuja una página de inicio: un frame alto.", "Pulsa F y arrastra.", "frame"),
        node("hero", "Añade el bloque principal (héroe).", "Pulsa R y dibuja un rectángulo ancho arriba.", "rect"),
        node("title", "Ponle un titular que diga qué ofreces.", "Pulsa T sobre el bloque.", "text"),
      ],
      ["Primero el objetivo, después la plantilla."],
    ),
    lesson(
      "ui",
      "ux-jerarquia",
      "Retícula, jerarquía y espacio",
      9,
      "Ordenar para que se entienda de un vistazo.",
      [t("Tres niveles bastan", "Titular, texto y acción. Alinea a una retícula y usa múltiplos de 8 para los espacios.")],
      [
        node("frame", "Dibuja una pantalla.", "Pulsa F.", "frame"),
        node("h", "Añade un titular grande.", "Pulsa T.", "text"),
        node("p", "Añade un texto pequeño debajo.", "Pulsa T otra vez.", "text"),
        node("cta", "Y un botón: que sea lo más llamativo.", "Pulsa R.", "rect"),
      ],
      ["Si todo resalta, nada resalta."],
    ),
    lesson(
      "ui",
      "ux-acceso",
      "Accesibilidad y contraste",
      8,
      "Que cualquiera pueda usarlo.",
      [
        t(
          "Diseña para más personas",
          "Texto normal: contraste mínimo 4.5:1. Zonas para tocar de al menos 44 × 44. No comuniques algo solo con color.",
        ),
      ],
      [
        node("btn", "Dibuja un botón de al menos 44 de alto.", "Pulsa R y mira el alto en el panel derecho.", "rect"),
        node("label", "Ponle una etiqueta que contraste.", "Pulsa T sobre el botón.", "text"),
        look("gray", "Imagina la pantalla en gris: ¿se sigue entendiendo?", "Si dependía del color, añade un icono o texto."),
      ],
      ["Accesible es mejor para todos."],
    ),
  ],
};

export const portafolio: Course = {
  id: "portafolio",
  title: "Portafolio",
  space: "ui",
  level: "Intermedio",
  blurb: "Cuenta tu trabajo: caso de estudio, estructura y entrega.",
  lessons: [
    lesson(
      "ui",
      "port-caso",
      "Escribe un caso de estudio",
      12,
      "Contar el problema, tus decisiones y el resultado.",
      [
        t(
          "No muestres solo el final",
          "Problema, tu papel, proceso (bocetos, pruebas, lo que descartaste), resultado y qué aprendiste. Sé honesto con lo que hiciste tú.",
        ),
      ],
      [
        node("page", "Dibuja la página del caso.", "Pulsa F.", "frame"),
        node("title", "Título con el problema resuelto.", "Pulsa T.", "text"),
        node("img", "Reserva un espacio para la imagen principal.", "Pulsa R.", "rect"),
        look("story", "Escribe proceso, resultado y aprendizaje.", "Cortos: se leen en menos de dos minutos."),
      ],
      ["Importan tus decisiones, no solo la imagen."],
    ),
    lesson(
      "ui",
      "port-orden",
      "Estructura y entrega",
      10,
      "Armar el recorrido de tu portafolio y exportarlo.",
      [
        t(
          "Menos y mejor",
          "Entre 3 y 5 proyectos, el mejor primero. Inicio, casos, sobre ti y contacto. Puede ser un sitio o un PDF; cada estilo y disciplina admite formas distintas.",
        ),
      ],
      [
        node("home", "Dibuja la portada del portafolio.", "Pulsa F.", "frame"),
        node("case", "Dibuja la pantalla de un proyecto.", "Pulsa F.", "frame"),
        node("contact", "Añade cómo contactarte.", "Pulsa T.", "text"),
        look("export", "Exporta: HTML desde UI / Web, o PDF desde Contenido → Documento.", "Ábrelo en el teléfono antes de enviarlo."),
      ],
      ["Pruébalo como lo verá quien te contrate."],
    ),
  ],
};

export const creativo: Course = {
  id: "creativo",
  title: "Pensar como creativo",
  space: "general",
  level: "Principiante",
  blurb: "Ejercicios cortos para tener ideas, elegirlas y terminar proyectos.",
  lessons: [
    lesson(
      "foto",
      "crea-ideas",
      "Muchas ideas antes de elegir",
      12,
      "Separar el momento de crear del de juzgar.",
      [t("Cantidad primero", "Las primeras ideas son las de todos. Pon un reloj de 10 minutos y no borres nada.")],
      [
        { id: "one", say: "Anota una idea de cartel para un evento de tu barrio.", hint: "Pulsa T y haz clic.", done: added("text") },
        look("thirty", "Llega a 30 ideas en 10 minutos, aunque sean malas.", "Una palabra por idea basta."),
        look("pick", "Marca tres y di por qué.", "Elige con el objetivo delante, no por gusto."),
      ],
      ["Juzgar mientras ideas frena las dos cosas."],
    ),
    lesson(
      "foto",
      "crea-scamper",
      "Restricciones y SCAMPER",
      10,
      "Desatascarte con reglas.",
      [
        t(
          "Los límites ayudan",
          "Solo dos colores, solo formas geométricas, solo 30 minutos. SCAMPER: sustituir, combinar, adaptar, modificar, poner otro uso, eliminar y reordenar.",
        ),
      ],
      [
        { id: "shape", say: "Haz un motivo usando solo formas.", hint: "Herramienta Formas (U).", done: added("shape") },
        look("twist", "Aplícale dos verbos de SCAMPER y guarda ambas versiones.", "Duplica la capa antes de cambiarla."),
        look("block", "Si te bloqueas: cambia de tamaño, de herramienta o de lugar.", "Un descanso corto también cuenta."),
      ],
      ["Un límite claro da por dónde empezar."],
    ),
    lesson(
      "foto",
      "crea-proyecto",
      "Proyecto final: campaña propia",
      45,
      "Unir dibujo, foto, video y diseño en un encargo.",
      [
        t(
          "El brief",
          "Objetivo, público, mensaje en una frase, piezas (cartel, tres publicaciones, video corto y una página) y fecha. Pide crítica a alguien y haz una segunda versión.",
        ),
      ],
      [
        { id: "msg", say: "Escribe el mensaje de tu campaña en una frase.", hint: "Pulsa T.", done: added("text") },
        look("mood", "Arma un tablero de referencias (moodboard) y anota qué tomas de cada una.", "Referencia no es copia."),
        look("make", "Produce las piezas con un mismo estilo.", "Usa tu kit de marca."),
        look("crit", "Pide crítica con una pregunta concreta y mejora.", "Ejemplo: «¿Qué entiendes en tres segundos?»."),
      ],
      ["Terminar enseña más que perfeccionar."],
    ),
  ],
};
