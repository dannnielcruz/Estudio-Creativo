import type { Course } from "../types";
import { useDevelop } from "../../developStore";
import { J } from "../checks";
import { withSunset } from "../practice";
import type { StepCtx } from "../types";
import type { Adjustments, RasterLayer } from "@estudio/document";

const P = (name: string) => ({ name: `Práctica: ${name}`, width: 1200, height: 800, background: "#ffffff" });
const adj = (d: StepCtx["doc"]): Partial<Adjustments> =>
  (d.layers.find((l) => l.kind === "raster") as RasterLayer | undefined)?.adjustments ?? {};
const moved =
  (k: keyof Adjustments, dir: 1 | -1 | 0 = 0) =>
  (c: StepCtx) => {
    const a = adj(c.doc)[k] as number | undefined,
      b = adj(c.base)[k] as number | undefined;
    return typeof a === "number" && a !== (b ?? 0) && (dir === 0 || (dir === 1 ? a > (b ?? 0) : a < (b ?? 0)));
  };

export const revelado: Course = {
  id: "revelado",
  title: "Revelado de fotos",
  space: "revelado",
  level: "Principiante",
  blurb: "Corrige luz y color de una fotografía como en un cuarto oscuro digital: sin tocar el original.",
  lessons: [
    {
      id: "rev-luz",
      title: "Luz: exposición y contraste",
      minutes: 5,
      space: "revelado",
      goal: "Rescatar una foto apagada ajustando cuánta luz tiene y cómo se reparte.",
      theory: [
        {
          title: "Leer la luz",
          body: [
            "Exposición es el brillo general. Contraste es la diferencia entre zonas claras y oscuras. Luces y Sombras permiten recuperar detalle en cada extremo por separado.",
            "Empieza por la exposición, luego contraste y por último luces/sombras. Cambios pequeños suelen verse más naturales.",
          ],
          tip: "El revelado es no destructivo: siempre puedes volver al original con el botón de reiniciar.",
        },
      ],
      project: P("luz"),
      setup: withSunset("Foto apagada", true),
      steps: [
        {
          id: "exp",
          touch: "Abre el panel derecho (pestaña del borde) y arrastra «Exposición» hacia la derecha.",
          via: "right",
          say: "Sube la Exposición para dar más luz a la foto.",
          hint: "Panel derecho → deslizador «Exposición» hacia la derecha.",
          done: moved("exposure", 1),
        },
        {
          id: "con",
          touch: "Abre el panel derecho (pestaña del borde) y arrastra «Contraste» hacia la derecha.",
          via: "right",
          say: "Sube el Contraste para dar más fuerza.",
          hint: "Deslizador «Contraste» hacia la derecha.",
          done: moved("contrast", 1),
        },
        {
          id: "sha",
          touch: "Abre el panel derecho (pestaña del borde) y arrastra «Sombras» hacia la derecha.",
          via: "right",
          say: "Levanta las Sombras para recuperar detalle en las zonas oscuras.",
          hint: "Deslizador «Sombras» hacia la derecha.",
          done: moved("shadows", 1),
        },
        {
          id: "cmp",
          touch: "Toca «Antes» o «Dividido» en la barra de arriba.",
          say: "Compara con el original usando el botón de antes/después.",
          hint: "Usa «Antes» o «Dividido» en la barra superior del lienzo.",
          done: () => useDevelop.getState().compare !== "after",
        },
      ],
      recap: ["Exposición = brillo; contraste = fuerza.", "Sombras y luces recuperan detalle por separado."],
    },
    {
      id: "rev-color",
      title: "Color: balance y viveza",
      minutes: 5,
      space: "revelado",
      goal: "Dar calidez, color y ambiente a una foto sin que se vea artificial.",
      theory: [
        {
          title: "Temperatura y saturación",
          body: [
            "Temperatura mueve la foto hacia azul (frío) o amarillo (cálido). Un atardecer pide calidez; una foto de nieve, frialdad.",
            "Viveza sube los colores apagados sin quemar los ya intensos; Saturación sube todos por igual. Si dudas, usa Viveza.",
          ],
        },
      ],
      project: P("color"),
      setup: withSunset("Foto apagada", true),
      steps: [
        {
          id: "temp",
          touch: "Abre el panel derecho (pestaña del borde) y arrastra «Temperatura» hacia la derecha.",
          via: "right",
          say: "Calienta la foto subiendo la Temperatura.",
          hint: "Deslizador «Temperatura» hacia la derecha.",
          done: moved("temperature", 1),
        },
        {
          id: "vib",
          touch: "Abre el panel derecho (pestaña del borde) y arrastra «Viveza» hacia la derecha.",
          via: "right",
          say: "Sube la Viveza para recuperar color.",
          hint: "Deslizador «Viveza» hacia la derecha.",
          done: moved("vibrance", 1),
        },
        {
          id: "vig",
          touch: "Panel derecho → «Efectos» → «Viñeteado».",
          via: "right",
          say: "Añade un viñeteado suave para llevar la mirada al centro.",
          hint: "Panel derecho → «Efectos» → «Viñeteado».",
          done: (c) => adj(c.doc).vignette !== (adj(c.base).vignette ?? 0),
        },
      ],
      recap: ["Temperatura da ambiente cálido o frío.", "Viveza es más sutil que Saturación."],
    },
    {
      id: "rev-curvas",
      title: "Curvas y color por bandas",
      minutes: 6,
      space: "revelado",
      goal: "Controlar con precisión el tono y el color con curvas y ajustes por rango de color.",
      theory: [
        {
          title: "La curva en S",
          body: [
            "La curva relaciona luz de entrada con luz de salida. Una ligera «S» (bajar sombras, subir luces) da contraste elegante sin quemar.",
            "Los ajustes por color (HSL) cambian solo un rango, por ejemplo hacer más intensos los naranjas del atardecer sin tocar el azul del cielo.",
          ],
        },
      ],
      project: P("curvas"),
      setup: withSunset("Foto apagada", true),
      steps: [
        {
          id: "curve",
          touch: "Abre el panel derecho → «Curvas»; toca la línea y arrastra el punto.",
          via: "right",
          say: "Abre las Curvas y arrastra un punto para formar una «S» suave.",
          hint: "Panel derecho → Curvas: haz clic en la línea para crear un punto y arrástralo.",
          done: (c) =>
            J((adj(c.doc).curves as { rgb?: unknown } | undefined)?.rgb) !== J((adj(c.base).curves as { rgb?: unknown } | undefined)?.rgb),
        },
        {
          id: "hsl",
          touch: "Panel derecho → «Mezclador de color» → Saturación → Naranja.",
          via: "right",
          say: "En el Mezclador de color, sube la saturación de los naranjas.",
          hint: "Panel derecho → «Mezclador de color» → Saturación → Naranja.",
          done: (c) => J(adj(c.doc).hsl) !== J(adj(c.base).hsl),
        },
        {
          id: "preset",
          touch: "Panel derecho → «Preajustes»: escribe un nombre y toca Guardar.",
          via: "right",
          say: "Guarda tus ajustes como preajuste para reutilizarlos.",
          why: "Así aplicas tu «look» a otras fotos con un clic.",
          hint: "Panel derecho → «Preajustes»: escribe un nombre y pulsa Guardar.",
          done: () => useDevelop.getState().presets.length > 0,
        },
      ],
      recap: ["Una curva en S da contraste elegante.", "HSL ajusta un solo rango de color.", "Los preajustes guardan tu estilo."],
    },
  ],
};
