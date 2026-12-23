import type { Course } from "../types";
import { changed, toolIs, J } from "../checks";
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
      id: "foto-cuadro",
      title: "Texto en el lienzo",
      minutes: 5,
      space: "foto",
      goal: "Escribir directamente sobre la foto, en un cuadro que ajusta las líneas solo.",
      theory: [
        {
          title: "Texto libre o en cuadro",
          body: [
            "Un clic crea texto libre: la línea crece mientras escribes. Arrastrar crea un cuadro: las palabras saltan de línea al llegar al borde, ideal para párrafos.",
          ],
          tip: "Esc termina la edición; doble clic vuelve a editar.",
        },
      ],
      project: { name: "Práctica: texto en el lienzo", width: 1200, height: 800, background: "#ffffff" },
      steps: [
        {
          id: "tool",
          say: "Elige la herramienta Texto.",
          hint: "Barra izquierda → Texto (T).",
          sayTouch: "Toca la herramienta Texto.",
          touch: "Barra izquierda → Texto.",
          target: '[data-family="text"] | [data-tool="text"]',
          done: (c) => c.tool === "text",
        },
        {
          id: "box",
          say: "Arrastra sobre el lienzo para dibujar un cuadro, escribe una frase y pulsa Esc.",
          hint: "Arrastra en diagonal, escribe y pulsa Esc (o haz clic fuera).",
          sayTouch: "Arrastra para dibujar un cuadro, escribe una frase y toca fuera.",
          touch: "Arrastra en diagonal y escribe.",
          done: (c) => c.doc.layers.some((l) => l.kind === "text" && !!l.boxWidth && l.text.trim().length > 3),
        },
        {
          id: "size",
          say: "Cambia el tamaño de la letra del texto.",
          hint: "Con la capa de texto elegida, cambia «Tamaño» en la barra de opciones o en el panel.",
          via: "right",
          touch: "Panel derecho → «Tamaño» del texto.",
          done: (c) =>
            J(c.doc.layers.map((l) => (l.kind === "text" ? l.fontSize : 0))) !==
            J(c.base.layers.map((l) => (l.kind === "text" ? l.fontSize : 0))),
        },
      ],
      recap: ["Clic: texto libre. Arrastrar: texto en cuadro.", "Esc confirma el texto."],
    },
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
          touch: "Toca Selección y arrastra sobre el agua.",
          target: '[data-family="select"]',
          say: "Selecciona con el Marco (M) la zona inferior de la foto.",
          hint: "Pulsa M y arrastra sobre el agua.",
          done: (c) => !!c.app.selection,
        },
        {
          id: "filter",
          via: "menu",
          touch: "☰ → «Filtro» → «Desenfoque gaussiano…».",
          sayTouch: "Toca ☰ → Filtro → Desenfoque gaussiano… y aplica.",
          say: "Abre el menú Filtro y aplica un desenfoque.",
          hint: "Menú «Filtro» → «Desenfoque gaussiano…» → ajusta y aplica.",
          done: pixelsChanged,
        },
        {
          id: "undo",
          touch: "Toque rápido con dos dedos, o la flecha de deshacer de arriba.",
          sayTouch: "Deshaz el filtro: toca el lienzo una vez con dos dedos.",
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
        {
          id: "spot",
          touch: "Toca la familia Retoque y elige «Curación puntual».",
          sayTouch: "Elige Curación puntual: toca Retoque y después su modo en la barra de opciones.",
          say: "Elige Curación puntual (J).",
          hint: "Pulsa J, o elige Retoque en la barra y luego «Curación» en la barra de opciones.",
          target: '[data-testid="mode-spot"] | [data-family="retouch"]',
          done: toolIs("spot"),
        },
        {
          id: "heal",
          touch: "Toca o arrastra sobre un punto del cielo.",
          say: "Pasa la herramienta sobre una zona de la foto.",
          hint: "Haz clic o arrastra sobre un punto del cielo.",
          done: pixelsChanged,
        },
        {
          id: "clone",
          touch: "Toca «Elegir origen», en la barra de abajo, y marca el punto a copiar.",
          sayTouch: "Toca Retoque, elige el Sello de clonar, toca «Elegir origen», marca el sol y pinta en el cielo.",
          say: "Cambia al Sello de clonar (S), Alt+clic para tomar origen y pinta.",
          hint: "Pulsa S, Alt+clic en el sol y pinta en el cielo.",
          target: '[data-testid="mode-clone"] | [data-family="retouch"]',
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
          touch: "☰ → «Capa» → «Nueva capa de ajuste».",
          sayTouch: "Toca ☰ → Capa → Nueva capa de ajuste.",
          via: "menu",
          say: "Crea una capa de ajuste: Capa → Nueva capa de ajuste.",
          hint: "Menú «Capa» → «Nueva capa de ajuste».",
          done: (c) =>
            c.doc.layers.filter((l) => (l as RasterLayer).adjustsBelow).length >
            c.base.layers.filter((l) => (l as RasterLayer).adjustsBelow).length,
        },
        {
          id: "adj",
          touch: "Abre el panel derecho y mueve un deslizador del ajuste.",
          via: "right",
          say: "Sube la exposición o el contraste de la capa de ajuste.",
          hint: "Con la capa seleccionada, mueve un deslizador del panel de ajustes.",
          done: changed(
            (n, w) => n.kind === "raster" && w.kind === "raster" && JSON.stringify(n.adjustments) !== JSON.stringify(w.adjustments),
          ),
        },
        {
          id: "mask",
          touch: "☰ → «Capa» → «Añadir máscara (mostrar todo)».",
          via: "menu",
          say: "Añade una máscara a la capa de ajuste (Capa → Añadir máscara (mostrar todo)).",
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
          via: "menu",
          touch: "☰ → «Imagen» → «Transformación libre».",
          sayTouch: "Con la capa elegida, toca ☰ → Imagen → Transformación libre.",
          say: "Con la capa seleccionada, pulsa Ctrl/⌘ T.",
          hint: "Pulsa Ctrl (⌘ en Mac) y T para ver el marco.",
          done: () => useTransform.getState().active,
        },
        {
          id: "drag",
          touch: "Arrastra con el dedo una esquina del marco.",
          say: "Arrastra una esquina para escalar o gira desde fuera.",
          hint: "Arrastra una esquina del marco hacia dentro.",
          done: () => {
            const t = useTransform.getState();
            return t.active && !!t.box && !!t.startBox && JSON.stringify(t.box) !== JSON.stringify(t.startBox);
          },
        },
        {
          id: "apply",
          target: '[data-testid="tf-apply"]',
          touch: "Toca «Aplicar» en la barra de opciones.",
          sayTouch: "Confirma con el botón «Aplicar».",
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
            "Un mismo atajo puede hacer cosas distintas según el modo: en Vector la P es la Pluma, y en Revelado marca la foto como elegida. Así cada modo reutiliza teclas cómodas.",
            "No necesitas memorizar: hay una lista completa de atajos (botón «Atajos») y el buscador (Ctrl/⌘ K) los muestra junto a cada función.",
          ],
        },
      ],
      project: P("atajos"),
      setup: withSunset(),
      steps: [
        {
          id: "list",
          via: "menu",
          touch: "☰ → «Archivo» → «Atajos de teclado». Sirven si conectas un teclado.",
          sayTouch: "Abre la lista de atajos: ☰ → Archivo → Atajos de teclado.",
          say: "Abre la lista de atajos con el botón «Atajos» (o Ctrl/⌘ /).",
          hint: "Botón «Atajos», arriba a la derecha de los menús. También Ctrl/⌘ K → «atajos».",
          done: () => useShortcuts.getState().open,
        },
        {
          id: "close",
          touch: "Toca la X de la ventana.",
          sayTouch: "Cierra la lista.",
          say: "Ciérrala con Esc.",
          hint: "Pulsa Esc.",
          done: () => !useShortcuts.getState().open,
        },
        {
          id: "vec",
          touch: "Toca «Vector» arriba y luego la Pluma.",
          sayTouch: "Cambia a Vector y toca la Pluma (con teclado: P).",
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
          touch: "Toca el primer bloque.",
          sayTouch: "Fíjate: ya hay dos clips de práctica en la línea de tiempo. Toca el primero.",
          say: "Fíjate: ya hay dos clips de práctica en la línea de tiempo. Haz clic en el primero.",
          hint: "Haz clic en el bloque del primer clip.",
          manual: true,
          done: () => false,
        },
        {
          id: "color",
          touch: "Abre el panel derecho → «Color».",
          via: "right",
          say: "En el inspector, cambia la exposición o la saturación del clip.",
          hint: "Con el clip elegido, panel derecho → «Color» → mueve un deslizador.",
          done: (c) =>
            clips(c.doc).some(
              (k) => JSON.stringify(k.adjustments) !== JSON.stringify(clips(c.base).find((b) => b.id === k.id)?.adjustments),
            ),
        },
        {
          id: "scale",
          touch: "Panel derecho → «Transformar» → «Escala».",
          via: "right",
          say: "Sube la escala del clip por encima de 100 %.",
          hint: "Panel derecho → «Transformar» → «Escala».",
          done: (c) => clips(c.doc).some((k) => k.scale > (clips(c.base).find((b) => b.id === k.id)?.scale ?? 1)),
        },
        {
          id: "speed",
          touch: "Panel derecho → «Velocidad».",
          via: "right",
          say: "Cambia la velocidad del clip.",
          hint: "Panel derecho → «Velocidad».",
          done: (c) => clips(c.doc).some((k) => (k.speed ?? 1) !== (clips(c.base).find((b) => b.id === k.id)?.speed ?? 1)),
        },
      ],
      recap: ["Corregir color une clips distintos.", "Escalar permite recomponer.", "La velocidad crea cámara lenta o acelerada."],
    },
  ],
};
