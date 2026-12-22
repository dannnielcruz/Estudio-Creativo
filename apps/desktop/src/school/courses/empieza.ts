import type { Course } from "../types";
import { added, changed } from "../checks";
import { usePalette } from "../../search/paletteStore";
import { withSunset } from "../practice";

export const empieza: Course = {
  id: "empieza",
  title: "Empieza aquí",
  space: "general",
  level: "Principiante",
  blurb: "Lo básico para moverte con confianza: espacios de trabajo, buscador, atajos, guardar y exportar.",
  lessons: [
    {
      id: "espacios",
      title: "Un proyecto, muchos espacios",
      minutes: 4,
      space: "foto",
      goal: "Entender que el mismo proyecto se trabaja desde distintos espacios y cambiar entre ellos con un clic.",
      theory: [
        {
          title: "Espacios de trabajo",
          body: [
            "Estudio reúne varias apps en una: Foto, Vector, Revelado, Video, Motion, UI/Web, Contenido y Marca. Cada espacio muestra solo las herramientas de esa disciplina para que no te abrume.",
            "El proyecto es el mismo en todos. Si dibujas un logo en Vector y luego pasas a Foto, el logo sigue ahí como capa: no hay que exportar ni reabrir nada.",
          ],
          tip: "El color de acento cambia con cada espacio: te avisa dónde estás sin leer nada.",
        },
      ],
      project: { name: "Práctica: espacios", width: 1200, height: 800, background: "#ffffff" },
      setup: withSunset(),
      steps: [
        {
          id: "vec",
          say: "Cambia a Vector con la pestaña de arriba.",
          why: "Es el espacio para logos e ilustraciones.",
          hint: "Haz clic en «Vector» en la barra superior.",
          target: '[data-ws="vector"]',
          done: (c) => c.app.workspace === "vector",
        },
        {
          id: "rev",
          say: "Ahora ve a Revelado. Fíjate que la foto sigue ahí.",
          hint: "Haz clic en «Revelado» en la barra superior.",
          target: '[data-ws="revelado"]',
          done: (c) => c.app.workspace === "revelado",
        },
        {
          id: "foto",
          say: "Vuelve a Foto.",
          hint: "Haz clic en «Foto» en la barra superior.",
          target: '[data-ws="foto"]',
          done: (c) => c.app.workspace === "foto",
        },
        {
          id: "shape",
          touch:
            "Toca la herramienta Formas en la barra izquierda y arrastra con el dedo o el lápiz sobre la imagen. Si el dedo mueve la vista, cambia «Mover» a «Herramienta» arriba.",
          say: "Elige la herramienta Formas (U) y arrastra sobre la foto para dibujar un rectángulo.",
          why: "Las formas son capas: puedes moverlas y editarlas después.",
          hint: "Pulsa U, y arrastra con el ratón sobre la imagen.",
          target: '[data-family="shape"]',
          space: "foto",
          done: added("shape"),
        },
      ],
      recap: [
        "Cambiar de espacio no cierra el proyecto.",
        "Cada espacio muestra solo sus herramientas.",
        "Las formas se crean como capas editables.",
      ],
    },
    {
      id: "buscador",
      title: "Buscador y atajos",
      minutes: 3,
      space: "foto",
      goal: "Encontrar cualquier función escribiendo lo que quieres hacer, y usar atajos de teclado.",
      theory: [
        {
          title: "No memorices menús",
          body: [
            "El buscador (Ctrl/⌘ K) entiende lo que escribes: «desenfocar», «quitar fondo» o hasta nombres de otras apps como «figma» o «lightroom». Ejecuta la función o te lleva al espacio correcto.",
            "Los atajos de una letra seleccionan herramientas: V mover, B pincel, T texto, U formas. Aprender cinco te ahorra horas.",
          ],
        },
      ],
      project: { name: "Práctica: buscador", width: 1200, height: 800, background: "#ffffff" },
      setup: withSunset(),
      steps: [
        {
          id: "open",
          touch: "Toca el icono de la lupa en la barra superior.",
          sayTouch: "Abre el buscador con la lupa de arriba.",
          say: "Abre el buscador con Ctrl/⌘ K.",
          hint: "Pulsa Ctrl (⌘ en Mac) y K o F. También sirve la lupa de la barra superior.",
          target: '[data-testid="search-open"]',
          done: () => usePalette.getState().open,
        },
        {
          id: "brush",
          touch: "Escribe pincel y toca el resultado «Pincel».",
          sayTouch: "Escribe «pincel» y toca el primer resultado.",
          say: "Escribe «pincel» y pulsa Enter para elegir esa herramienta.",
          hint: "Escribe pincel, comprueba que el primer resultado dice Pincel y pulsa Enter.",
          done: (c) => c.tool === "brush" && !usePalette.getState().open,
        },
        {
          id: "move",
          target: '[data-tool="move"]',
          touch: "Es la primera herramienta de la barra izquierda. Con teclado conectado también funciona la V.",
          sayTouch: "Ahora toca la herramienta Mover.",
          say: "Ahora cambia a Mover con el atajo V.",
          why: "Un atajo es más rápido que ir a buscar el botón.",
          hint: "Con el foco en el lienzo (no en un campo de texto), pulsa la tecla V.",
          done: (c) => c.tool === "move",
        },
      ],
      recap: ["Ctrl/⌘ K encuentra funciones por significado.", "Los atajos de una letra cambian de herramienta."],
    },
    {
      id: "guardar",
      title: "Guardar y exportar",
      minutes: 4,
      space: "foto",
      goal: "Poner nombre a tu proyecto, saber que se guarda solo y sacar una imagen final.",
      theory: [
        {
          title: "Proyecto vs. imagen final",
          body: [
            "El proyecto (.estudio) conserva capas, máscaras y ajustes: es tu archivo de trabajo. Se autoguarda mientras trabajas.",
            "Exportar crea una imagen final (PNG con transparencia, JPG más ligero, o PDF/TIFF para imprenta). El proyecto sigue intacto.",
          ],
          tip: "Guarda siempre el proyecto además de exportar: así podrás cambiar cosas mañana.",
        },
      ],
      project: { name: "Práctica: guardar", width: 1200, height: 800, background: "#ffffff" },
      setup: withSunset(),
      steps: [
        {
          id: "name",
          via: "menu",
          touch: "La barra de la tablet no muestra el nombre: se pide al guardar desde ☰.",
          sayTouch: "En tablet el nombre del proyecto se elige al guardar. Toca «Ya lo hice» para seguir.",
          say: "Cambia el nombre del proyecto en la barra de arriba por el tuyo.",
          hint: "Haz clic en el nombre junto a los botones, escribe otro y pulsa Enter.",
          target: ".doc-name",
          done: (c) => c.doc.name !== c.base.name,
        },
        {
          id: "layer",
          touch: "Toca Formas en la barra izquierda y arrastra sobre la imagen.",
          target: '[data-family="shape"]',
          say: "Añade una forma (U) para tener algo que conservar.",
          hint: "Pulsa U y arrastra sobre la imagen.",
          done: added("shape"),
        },
        {
          id: "opacity",
          touch: "Abre el panel de la derecha (pestaña del borde) y mueve «Opacidad».",
          via: "right",
          say: "Baja la opacidad de la capa nueva en el panel de la derecha.",
          hint: "Selecciona la capa en el panel de capas y mueve el control de opacidad.",
          done: changed((n, w) => n.opacity < w.opacity),
        },
        {
          id: "export",
          via: "menu",
          touch: "Toca ☰ arriba; en «Archivo» elige «Exportar · PNG».",
          sayTouch: "Abre ☰ → Archivo → Exportar · PNG.",
          say: "Abre el menú Exportar y elige PNG.",
          why: "Así se crea la imagen final para compartir.",
          hint: "Botón «Exportar» arriba a la derecha → PNG.",
          manual: true,
          done: () => false,
        },
      ],
      recap: ["El proyecto se autoguarda; exportar crea la imagen final.", "PNG conserva transparencia; JPG pesa menos."],
    },
  ],
};
