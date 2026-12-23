import type { Course } from "../types";
import { added, changed } from "../checks";
import { withRect, withText } from "../practice";
import type { StudioDocument } from "@estudio/document";

/** Fundamentos comunes a todas las rutas: color y tipografía. */
const paper = (name: string) => ({ name: `Fundamentos: ${name}`, width: 1200, height: 800, background: "#ffffff" });
const fillChanged = changed((n, w) => n.kind === "shape" && w.kind === "shape" && n.fill !== w.fill);
const palette = (d: StudioDocument) => [0, 1, 2].reduce((out, i) => withRect(out, 140 + i * 320, 250, "#9ca3af", 280, 300), d);

export const fundamentos: Course = {
  id: "fundamentos",
  title: "Color y tipografía",
  space: "general",
  level: "Principiante",
  blurb: "La base para cualquier ruta: cómo se organiza el color y cómo se ordena un texto.",
  lessons: [
    {
      id: "color-rueda",
      title: "La rueda de color",
      minutes: 8,
      space: "foto",
      goal: "Reconocer tono, saturación y claridad y elegir un color con intención.",
      theory: [
        { title: "Míralo paso a paso", body: [], demo: "color-rueda" },
        {
          title: "Tres medidas de un color",
          body: [
            "Tono es el nombre (rojo, azul). Saturación, qué tan puro o grisáceo. Claridad, qué tan claro u oscuro.",
            "En pantalla la luz mezcla rojo, verde y azul; al imprimir se mezclan cian, magenta, amarillo y negro.",
          ],
        },
      ],
      project: paper("color"),
      setup: palette,
      steps: [
        {
          id: "one",
          say: "Cambia el relleno del primer rectángulo por un tono puro.",
          hint: "Selecciona la forma y cambia «Relleno» en el panel derecho.",
          via: "right",
          done: fillChanged,
        },
        {
          id: "two",
          say: "Al segundo ponle el mismo tono, menos saturado.",
          hint: "En el selector de color baja la saturación.",
          via: "right",
          done: fillChanged,
        },
        { id: "three", say: "Al tercero, el mismo tono pero mucho más claro.", hint: "Sube la claridad.", via: "right", done: fillChanged },
      ],
      recap: ["Tono, saturación y claridad describen cualquier color.", "Cambiar solo una medida crea familias que combinan."],
    },
    {
      id: "color-armonias",
      title: "Armonías y la regla 60-30-10",
      minutes: 8,
      space: "foto",
      goal: "Armar una paleta de tres colores que funcione.",
      theory: [
        { title: "Míralo paso a paso", body: [], demo: "color-armonias" },
        {
          title: "Cómo elegir",
          body: [
            "Empieza por un color que tenga sentido para el tema. Saca los otros dos de la rueda y comprueba que se distingan en claridad.",
          ],
        },
      ],
      project: paper("paleta"),
      setup: palette,
      steps: [
        {
          id: "base",
          say: "Pinta el primer rectángulo con tu color principal.",
          hint: "Relleno en el panel derecho.",
          via: "right",
          done: fillChanged,
        },
        {
          id: "second",
          say: "Pinta el segundo con un análogo del primero.",
          hint: "Un vecino en la rueda.",
          via: "right",
          done: fillChanged,
        },
        {
          id: "accent",
          say: "Pinta el tercero con el complementario, como acento.",
          hint: "El opuesto en la rueda.",
          via: "right",
          done: fillChanged,
        },
      ],
      recap: ["60 % dominante, 30 % de apoyo, 10 % de acento.", "Comprueba la claridad además del tono."],
    },
    {
      id: "tipo-jerarquia",
      title: "Jerarquía tipográfica",
      minutes: 8,
      space: "foto",
      goal: "Ordenar un cartel para que se lea en el orden que quieres.",
      theory: [
        { title: "Míralo paso a paso", body: [], demo: "tipo-jerarquia" },
        {
          title: "Menos es más",
          body: [
            "Una familia tipográfica y dos pesos bastan. La diferencia de tamaño entre título y texto debe notarse sin dudar: al menos el doble.",
          ],
        },
      ],
      project: paper("cartel"),
      setup: (d) =>
        ["Feria de diseño", "Sábado 10 h", "Entrada libre"].reduce(
          (out, t, i) => withText(out, t, 120, 160 + i * 120, { fontSize: 48 }),
          d,
        ),
      steps: [
        {
          id: "title",
          say: "Agranda el título hasta que mande en el cartel.",
          hint: "Selecciona el texto y sube «Tamaño» (al menos el doble).",
          via: "right",
          done: changed((n, w) => n.kind === "text" && w.kind === "text" && n.fontSize > w.fontSize),
        },
        {
          id: "group",
          say: "Junta la hora y la entrada para que se lean como un grupo.",
          hint: "Con Mover, arrastra uno hacia el otro.",
          done: changed((n, w) => n.kind === "text" && w.kind === "text" && n.y !== w.y),
        },
        {
          id: "accent",
          say: "Añade una forma de color detrás de una sola línea.",
          hint: "Herramienta Formas (U); luego súbela o bájala en las capas.",
          target: '[data-family="shape"]',
          done: added("shape"),
        },
      ],
      recap: ["Tamaño y peso marcan el orden de lectura.", "Agrupar y dejar aire ordena sin añadir nada."],
    },
  ],
};
