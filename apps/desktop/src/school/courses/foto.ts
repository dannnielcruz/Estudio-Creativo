import type { Course } from "../types";
import { added, changed, toolIs, J } from "../checks";
import { withSunset, withRect } from "../practice";

const P = (name: string) => ({ name: `Práctica: ${name}`, width: 1200, height: 800, background: "#ffffff" });

export const foto: Course = {
  id: "foto",
  title: "Editar fotos",
  space: "foto",
  level: "Principiante",
  blurb: "Capas, selecciones, texto, máscaras y estilos: la base de la edición de imágenes con capas.",
  lessons: [
    {
      id: "foto-capas",
      title: "Capas: la base de todo",
      minutes: 6,
      space: "foto",
      goal: "Entender las capas como hojas transparentes apiladas: añadir, mezclar y ordenar elementos sin dañar la foto.",
      theory: [
        {
          title: "Hojas de acetato",
          body: [
            "Imagina tu foto impresa y, encima, hojas de acetato transparente con dibujos, textos o formas. Cada hoja es una capa. Puedes mover, ocultar o borrar una sin tocar las demás.",
            "Lo que está arriba en la lista se ve por encima. La opacidad decide cuánto deja ver lo de abajo.",
          ],
          tip: "Trabajar en capas separadas es lo que te permite corregir mañana lo que hiciste hoy.",
        },
      ],
      project: P("capas"),
      setup: withSunset(),
      steps: [
        {
          id: "shape",
          say: "Elige Formas (U) y dibuja un rectángulo sobre la foto.",
          why: "Cada forma nueva vive en su propia capa.",
          hint: "Pulsa U y arrastra sobre la imagen.",
          target: '[title^="Formas"]',
          done: added("shape"),
        },
        {
          id: "text",
          say: "Elige Texto (T), haz clic en la foto y escribe algo.",
          hint: "Pulsa T, haz clic dentro de la imagen y escribe; pulsa Esc o haz clic fuera para terminar.",
          target: '[title^="Texto"]',
          done: added("text"),
        },
        {
          id: "opacity",
          say: "Baja la opacidad de una capa en el panel derecho para que deje ver lo de abajo.",
          hint: "Selecciona la capa en el panel de capas y mueve el control «Opacidad».",
          done: changed((n, w) => n.opacity < w.opacity),
        },
        {
          id: "rename",
          say: "Cambia el nombre de una capa (doble clic en su nombre).",
          why: "Los nombres claros ahorran tiempo cuando hay muchas capas.",
          hint: "Haz doble clic sobre el nombre de la capa en el panel y escribe uno nuevo.",
          done: changed((n, w) => n.name !== w.name),
        },
      ],
      recap: [
        "Cada elemento vive en su propia capa.",
        "La opacidad mezcla una capa con las de abajo.",
        "Nombrar las capas mantiene el orden.",
      ],
    },
    {
      id: "foto-seleccion",
      title: "Seleccionar con precisión",
      minutes: 6,
      space: "foto",
      goal: "Elegir una parte de la imagen para trabajar solo en ella: rectángulo, lazo y varita mágica.",
      theory: [
        {
          title: "Selecciona antes de editar",
          body: [
            "Una selección delimita dónde se aplican los cambios: pintar, borrar, rellenar o aplicar un filtro afecta solo a esa zona. Las líneas punteadas marcan el borde.",
            "La varita mágica elige por color parecido (útil para un cielo liso). El lazo sigue el contorno que dibujas. El marco rectangular es para formas regulares.",
          ],
          tip: "Si la varita elige de más, baja su tolerancia en la barra de opciones.",
        },
      ],
      project: P("selección"),
      setup: withSunset(),
      steps: [
        {
          id: "marquee",
          say: "Elige el Marco (M) y arrastra para seleccionar un rectángulo.",
          hint: "Pulsa M y arrastra sobre la imagen.",
          target: '[title^="Selección rectangular"]',
          done: (c) => !!c.app.selection,
        },
        {
          id: "deselect",
          say: "Quita la selección con Ctrl/⌘ D.",
          why: "Deseleccionar evita editar por accidente la zona anterior.",
          hint: "Pulsa Ctrl (⌘ en Mac) y D.",
          done: (c) => !c.app.selection,
        },
        {
          id: "wand",
          say: "Elige la Varita (W) y haz clic en el cielo.",
          hint: "Pulsa W y haz clic sobre el cielo de la foto.",
          target: '[title^="Varita"]',
          done: (c) => c.tool === "wand" && !!c.app.selection,
        },
        {
          id: "lasso",
          say: "Prueba el Lazo (L): dibuja libremente alrededor del sol.",
          hint: "Pulsa L, mantén pulsado y rodea el sol; suelta para cerrar.",
          target: '[title^="Lazo"]',
          done: (c) => c.tool === "lasso" && !!c.app.selection,
        },
      ],
      recap: [
        "Seleccionar limita dónde actúan los cambios.",
        "Marco para formas regulares, varita por color, lazo a mano alzada.",
        "Ctrl/⌘ D deselecciona.",
      ],
    },
    {
      id: "foto-texto",
      title: "Texto que se lee bien",
      minutes: 6,
      space: "foto",
      goal: "Añadir un título sobre una foto con buena jerarquía, tamaño y contraste.",
      theory: [
        {
          title: "Jerarquía tipográfica",
          body: [
            "El ojo lee primero lo más grande y contrastado. Un título grande y un subtítulo pequeño crean orden: el lector sabe por dónde empezar.",
            "Para que se lea: contraste fuerte con el fondo (texto claro sobre zonas oscuras), tamaño suficiente y pocas palabras.",
          ],
          tip: "Si el fondo es complicado, ponle una sombra suave al texto o una forma semitransparente detrás.",
        },
      ],
      project: P("texto"),
      setup: withSunset(),
      steps: [
        {
          id: "title",
          say: "Escribe un título con la herramienta Texto (T) sobre el cielo.",
          hint: "Pulsa T, haz clic en el cielo y escribe.",
          target: '[title^="Texto"]',
          done: added("text"),
        },
        {
          id: "size",
          say: "Hazlo más grande: cambia el tamaño de fuente.",
          hint: "Con la capa de texto seleccionada, cambia «Tamaño» en el panel o en la barra de opciones.",
          done: changed((n, w) => n.kind === "text" && w.kind === "text" && n.fontSize > w.fontSize),
        },
        {
          id: "color",
          say: "Cambia el color del texto a uno claro que contraste con el cielo.",
          hint: "En el panel de la capa de texto, usa el selector de color.",
          done: changed((n, w) => n.kind === "text" && w.kind === "text" && n.color !== w.color),
        },
        {
          id: "shadow",
          say: "Activa una sombra en los estilos de la capa.",
          why: "Una sombra suave separa el texto del fondo.",
          hint: "Panel de la capa → sección de estilos → casilla «Sombra».",
          done: changed((n, w) => !!n.fx?.shadow?.enabled && !w.fx?.shadow?.enabled),
        },
      ],
      recap: [
        "Un título grande y claro crea jerarquía.",
        "El contraste decide si se lee.",
        "Una sombra suave ayuda sobre fondos complejos.",
      ],
    },
    {
      id: "foto-mascaras",
      title: "Máscaras y mezcla",
      minutes: 7,
      space: "foto",
      goal: "Ocultar partes de una capa sin borrarlas (máscara) y mezclar capas con modos de fusión.",
      theory: [
        {
          title: "Ocultar sin borrar",
          body: [
            "Una máscara de capa es un «antifaz»: lo blanco se ve, lo negro se oculta. Como no borras píxeles, puedes arrepentirte y volver a mostrarlos.",
            "Los modos de fusión cambian cómo una capa se combina con las de abajo: Multiplicar oscurece, Trama aclara, Superponer da contraste.",
          ],
          tip: "Una máscara con degradado hace que una capa se funda suavemente con la de abajo.",
        },
      ],
      project: P("máscaras"),
      setup: (d) => withRect(withSunset()(d) as never, 200, 200, "#ff3d7f", 500, 300) as never,
      steps: [
        {
          id: "mask",
          say: "Con la forma rosa seleccionada, ve a Capa → Añadir máscara (mostrar todo).",
          hint: "Haz clic en la forma en el panel de capas, abre el menú «Capa» y elige «Añadir máscara (mostrar todo)».",
          done: changed((n, w) => !!n.mask && !w.mask),
        },
        {
          id: "brush",
          say: "Elige el Pincel (B) y pinta sobre la forma en negro: se irá ocultando.",
          why: "Negro oculta, blanco muestra.",
          hint: "Pulsa B, cambia el color a negro (tecla D / selector) y pinta sobre la forma.",
          target: '[title^="Pincel"]',
          done: (c) => c.tool === "brush" && changed((n, w) => !!n.mask && !!w.mask && J(n.mask) !== J(w.mask))(c),
        },
        {
          id: "blend",
          say: "Cambia el modo de fusión de la forma a Multiplicar.",
          hint: "En el panel de la capa, abre «Fusión» y elige Multiplicar.",
          done: changed((n, w) => n.blendMode === "multiply" && w.blendMode !== "multiply"),
        },
      ],
      recap: ["Las máscaras ocultan sin borrar.", "Negro oculta, blanco muestra.", "Multiplicar oscurece y mezcla con la capa de abajo."],
    },
  ],
};
