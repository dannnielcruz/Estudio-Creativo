import type { Course } from "../types";
import { changed } from "../checks";
import { withSunset } from "../practice";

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
  ],
};
