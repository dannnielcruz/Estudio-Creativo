import type { Course } from "../types";
import { changed, toolIs } from "../checks";
import { sunsetFile, withSunset } from "../practice";
import { importFiles } from "../../video/videoStore";
import { useTransform } from "../../transformOps";
import { useShortcuts } from "../../shortcuts/dialogStore";
import type { StudioDocument, RasterLayer } from "@estudio/document";

const P = (name: string, w = 1200, h = 800) => ({ name: `Práctica: ${name}`, width: w, height: h, background: "#ffffff" });
const clips = (d: StudioDocument) => d.timeline.tracks.flatMap((t) => t.clips);
const pixelsChanged = changed((n, w) => n.kind === "raster" && w.kind === "raster" && n.assetId !== w.assetId);
const geometry = changed(
  (n, w) =>
    n.x !== w.x ||
    n.y !== w.y ||
    (n as RasterLayer).width !== (w as RasterLayer).width ||
    (n as RasterLayer).height !== (w as RasterLayer).height ||
    ((n as { rotation?: number }).rotation ?? 0) !== ((w as { rotation?: number }).rotation ?? 0),
);

export const fotoAvanzado: Course = {
  id: "foto2",
  title: "Foto avanzado",
  space: "foto",
  level: "Intermedio",
  blurb: "Filtros, retoque, capas de ajuste y transformación libre para llevar tus fotos al siguiente nivel.",
  lessons: [
    {
      id: "foto-filtros",
      title: "Filtros y deshacer",
      minutes: 5,
      space: "foto",
      goal: "Aplicar un filtro a una zona y confiar en deshacer para probar sin miedo.",
      theory: [
        {
          title: "Filtros: probar y comparar",
          body: [
            "Un filtro cambia los píxeles de la capa: desenfocar, enfocar, ruido, mínimo/máximo… Si hay una selección activa, solo afecta a esa zona.",
            "Como deshacer siempre está a un atajo, prueba valores extremos para ver el efecto y luego baja la intensidad.",
          ],
          tip: "Para un desenfoque creíble, selecciona con borde suave (calado) antes de aplicar.",
        },
      ],
      project: P("filtros"),
      setup: withSunset(),
      steps: [
        {
          id: "sel",
          say: "Selecciona con el Marco (M) la zona inferior de la foto.",
          hint: "Pulsa M y arrastra sobre el agua.",
          done: (c) => !!c.app.selection,
        },
        {
          id: "filter",
          say: "Abre el menú Filtro y aplica un desenfoque.",
          hint: "Menú «Filtro» → Desenfoque → ajusta y aplica.",
          done: pixelsChanged,
        },
        {
          id: "undo",
          say: "Deshaz el filtro con Ctrl/⌘ Z.",
          hint: "Pulsa Ctrl (⌘ en Mac) y Z.",
          done: (c) => c.doc !== c.base && c.app.histIndex < c.app.histLabels.length - 1,
        },
      ],
      recap: ["Los filtros afectan a la selección activa.", "Deshacer permite probar sin riesgo."],
    },
    {
      id: "foto-retoque",
      title: "Retoque: curar y clonar",
      minutes: 6,
      space: "foto",
      goal: "Quitar imperfecciones con Curación puntual y copiar zonas con el Sello.",
      theory: [
        {
          title: "Curar vs. clonar",
          body: [
            "Curación puntual elimina un defecto pequeño tomando textura de alrededor y adaptando luz y color: ideal para manchas.",
            "El Sello de clonar copia píxeles exactos de otra zona (Alt+clic para elegir el origen): útil para duplicar o tapar objetos.",
          ],
          tip: "Trabaja siempre en una capa nueva de retoque para poder corregir sin dañar la foto.",
        },
      ],
      project: P("retoque"),
      setup: withSunset(),
      steps: [
        { id: "spot", say: "Elige Curación puntual (J).", hint: "Pulsa J.", target: '[title^="Curación puntual"]', done: toolIs("spot") },
        {
          id: "heal",
          say: "Pasa la herramienta sobre una zona de la foto.",
          hint: "Haz clic o arrastra sobre un punto del cielo.",
          done: pixelsChanged,
        },
        {
          id: "clone",
          say: "Cambia al Sello de clonar (S), Alt+clic para tomar origen y pinta.",
          hint: "Pulsa S, Alt+clic en el sol y pinta en el cielo.",
          target: '[title^="Sello"]',
          done: (c) => c.tool === "clone" && pixelsChanged(c),
        },
      ],
      recap: ["Curación adapta textura y luz.", "El sello copia píxeles exactos de un origen."],
    },
    {
      id: "foto-ajuste",
      title: "Capas de ajuste",
      minutes: 6,
      space: "foto",
      goal: "Corregir luz y color sin tocar los píxeles, con una capa de ajuste.",
      theory: [
        {
          title: "Edición no destructiva",
          body: [
            "Una capa de ajuste aplica correcciones (exposición, color) a todo lo que hay debajo, pero vive aparte: la apagas, la cambias o la borras sin dañar la foto.",
            "Con una máscara, el ajuste solo se nota en la zona que elijas: por ejemplo, oscurecer solo el cielo.",
          ],
        },
      ],
      project: P("ajuste"),
      setup: withSunset("Atardecer", true),
      steps: [
        {
          id: "add",
          say: "Crea una capa de ajuste: Capa → Nueva capa de ajuste.",
          hint: "Menú «Capa» → «Nueva capa de ajuste».",
          done: (c) =>
            c.doc.layers.filter((l) => (l as RasterLayer).adjustsBelow).length >
            c.base.layers.filter((l) => (l as RasterLayer).adjustsBelow).length,
        },
        {
          id: "adj",
          say: "Sube la exposición o el contraste de la capa de ajuste.",
          hint: "Con la capa seleccionada, mueve un deslizador del panel de ajustes.",
          done: changed(
            (n, w) => n.kind === "raster" && w.kind === "raster" && JSON.stringify(n.adjustments) !== JSON.stringify(w.adjustments),
          ),
        },
        {
          id: "mask",
          say: "Añade una máscara a la capa de ajuste (Capa → Añadir máscara).",
          hint: "Así el ajuste solo afecta donde pintes en blanco.",
          done: changed((n, w) => !!n.mask && !w.mask),
        },
      ],
      recap: ["Las capas de ajuste no tocan los píxeles.", "La máscara limita dónde actúa."],
    },
    {
      id: "foto-transformar",
      title: "Transformación libre (⌘T)",
      minutes: 5,
      space: "foto",
      goal: "Mover, escalar y girar una capa con el marco de transformación.",
      theory: [
        {
          title: "Un marco para todo",
          body: [
            "La transformación libre dibuja un marco alrededor de la capa: arrastra dentro para mover, las esquinas para escalar (Mayús mantiene proporción) y fuera de las esquinas para girar.",
            "Confirma con Enter o cancela con Esc: nada se aplica hasta que confirmas.",
          ],
          tip: "Escalar una imagen de píxeles a más del 100 % la hace borrosa; reduce sin miedo, amplía con cuidado.",
        },
      ],
      project: P("transformar"),
      setup: (d) => withSunset()(d),
      steps: [
        {
          id: "begin",
          say: "Con la capa seleccionada, pulsa Ctrl/⌘ T.",
          hint: "Pulsa Ctrl (⌘ en Mac) y T para ver el marco.",
          done: () => useTransform.getState().active,
        },
        {
          id: "drag",
          say: "Arrastra una esquina para escalar o gira desde fuera.",
          hint: "Arrastra una esquina del marco hacia dentro.",
          done: () => {
            const t = useTransform.getState();
            return t.active && !!t.box && !!t.startBox && JSON.stringify(t.box) !== JSON.stringify(t.startBox);
          },
        },
        {
          id: "apply",
          say: "Confirma con Enter.",
          hint: "Pulsa Enter para aplicar la transformación.",
          done: (c) => !useTransform.getState().active && geometry(c),
        },
      ],
      recap: ["Ctrl/⌘ T abre el marco de transformación.", "Mayús mantiene proporción.", "Enter aplica y Esc cancela."],
    },
  ],
};

export const atajos: Course = {
  id: "atajos",
  title: "Atajos y velocidad",
  space: "general",
  level: "Principiante",
  blurb: "Trabaja más rápido: atajos por modo, lista de atajos y buscador.",
  lessons: [
    {
      id: "atajos-modos",
      title: "Atajos que cambian con el modo",
      minutes: 4,
      space: "foto",
      goal: "Saber que cada modo tiene sus atajos y dónde consultarlos.",
      theory: [
        {
          title: "Un atajo, un modo",
          body: [
            "Un mismo atajo puede hacer cosas distintas según el modo: en Foto P no es lo mismo que en Vector (donde es la Pluma). Así cada modo reutiliza teclas cómodas.",
            "No necesitas memorizar: hay una lista completa de atajos y el buscador (Ctrl/⌘ K) los muestra junto a cada función.",
          ],
        },
      ],
      project: P("atajos"),
      setup: withSunset(),
      steps: [
        {
          id: "list",
          say: "Abre la lista de atajos desde el menú de ayuda o con el buscador («atajos»).",
          hint: "Ctrl/⌘ K → escribe «atajos» → Enter.",
          done: () => useShortcuts.getState().open,
        },
        { id: "close", say: "Ciérrala con Esc.", hint: "Pulsa Esc.", done: () => !useShortcuts.getState().open },
        {
          id: "vec",
          say: "Cambia a Vector y pulsa P para tomar la Pluma.",
          hint: "Haz clic en «Vector» y pulsa P con el foco en el lienzo.",
          done: (c) => c.app.workspace === "vector" && c.tool === "pen",
        },
      ],
      recap: ["Los atajos dependen del modo.", "La lista de atajos y el buscador te los recuerdan."],
    },
  ],
};

export const videoColor: Course = {
  id: "video2",
  title: "Video: color y ritmo",
  space: "video",
  level: "Intermedio",
  blurb: "Con imágenes de práctica incluidas: corrige color, escala y ajusta la velocidad de un clip.",
  lessons: [
    {
      id: "video-color",
      title: "Color y escala de un clip",
      minutes: 6,
      space: "video",
      goal: "Corregir el color de un clip y ajustar su escala y posición.",
      theory: [
        {
          title: "Igualar el aspecto",
          body: [
            "Los clips de distintas cámaras o momentos rara vez coinciden. Corregir exposición y color en cada uno hace que parezcan de la misma escena.",
            "Escalar un clip un poco (110 %) permite recomponer y quitar bordes sin que se note.",
          ],
        },
      ],
      project: P("video color", 1280, 720),
      after: async () => {
        await importFiles([await sunsetFile("atardecer.png", true), await sunsetFile("atardecer-2.png")], { addToTimeline: true, at: 0 });
      },
      steps: [
        {
          id: "clips",
          say: "Fíjate: ya hay dos clips de práctica en la línea de tiempo. Haz clic en el primero.",
          hint: "Haz clic en el bloque del primer clip.",
          manual: true,
          done: () => false,
        },
        {
          id: "color",
          say: "En el inspector, cambia la exposición o la saturación del clip.",
          hint: "Panel derecho → Color del clip → mueve un deslizador.",
          done: (c) =>
            clips(c.doc).some(
              (k) => JSON.stringify(k.adjustments) !== JSON.stringify(clips(c.base).find((b) => b.id === k.id)?.adjustments),
            ),
        },
        {
          id: "scale",
          say: "Sube la escala del clip por encima de 100 %.",
          hint: "Inspector → Transformar → Escala.",
          done: (c) => clips(c.doc).some((k) => k.scale > (clips(c.base).find((b) => b.id === k.id)?.scale ?? 1)),
        },
        {
          id: "speed",
          say: "Cambia la velocidad del clip.",
          hint: "Inspector → Velocidad.",
          done: (c) => clips(c.doc).some((k) => (k.speed ?? 1) !== (clips(c.base).find((b) => b.id === k.id)?.speed ?? 1)),
        },
      ],
      recap: ["Corregir color une clips distintos.", "Escalar permite recomponer.", "La velocidad crea cámara lenta o acelerada."],
    },
  ],
};
