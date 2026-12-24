import type { Course, StepCtx } from "../types";
import { added, changed, J } from "../checks";
import { withSunset, withRect } from "../practice";
import type { StudioDocument } from "@estudio/document";

const P = (name: string, w = 1200, h = 800) => ({ name: `Práctica: ${name}`, width: w, height: h, background: "#ffffff" });
const nodes = (d: StudioDocument) => Object.values(d.ui?.nodes ?? {});
const nodeCount = (d: StudioDocument, f: (n: ReturnType<typeof nodes>[number]) => boolean = () => true) => nodes(d).filter(f).length;
const grew = (f?: Parameters<typeof nodeCount>[1]) => (c: StepCtx) => nodeCount(c.doc, f) > nodeCount(c.base, f);
const brandColors = (d: StudioDocument) => d.brand?.colors.length ?? 0;

export const ui: Course = {
  id: "ui",
  title: "Diseño de apps y web",
  space: "ui",
  level: "Principiante",
  blurb: "Pantallas, auto layout, componentes y prototipos: el flujo de diseño de interfaces.",
  lessons: [
    {
      id: "ui-pantalla",
      title: "Tu primera pantalla",
      minutes: 6,
      space: "ui",
      goal: "Crear un frame, llenarlo con elementos y ordenarlos con auto layout.",
      theory: [
        {
          title: "Frames y auto layout",
          body: [
            "Un frame es una pantalla (o un contenedor dentro de ella). Todo lo que dibujas vive dentro de un frame.",
            "Auto layout ordena los hijos como una fila o columna con espacio fijo entre ellos, y se reajusta solo si cambias el texto. Es la base de diseños que se adaptan.",
          ],
          tip: "Piensa en cajas dentro de cajas: pantalla → sección → botón.",
        },
      ],
      project: P("pantalla", 1200, 800),
      steps: [
        {
          id: "frame",
          touch: "Toca Frame en la barra izquierda y arrastra en el lienzo.",
          say: "Elige Frame (F) y dibuja una pantalla en el lienzo.",
          hint: "Pulsa F y arrastra en el lienzo.",
          target: '[data-tool="frame"]',
          done: grew((n) => n.type === "frame"),
        },
        {
          id: "text",
          touch: "Toca Texto, toca dentro de la pantalla y escribe.",
          target: '[data-tool="text"]',
          say: "Añade un texto (T) dentro de la pantalla.",
          hint: "Pulsa T, haz clic dentro del frame y escribe.",
          done: grew((n) => n.type === "text"),
        },
        {
          id: "rect",
          touch: "Toca Rectángulo y arrastra dentro de la pantalla.",
          target: '[data-tool="rect"]',
          say: "Dibuja un rectángulo (R) que sirva de botón.",
          hint: "Pulsa R y arrastra dentro del frame.",
          done: grew((n) => n.type === "rect"),
        },
        {
          id: "al",
          touch: "Toca la pantalla, abre el panel derecho → «Auto layout».",
          via: "right",
          say: "Selecciona el frame y activa Auto layout en el panel de diseño.",
          why: "Así los elementos se ordenan solos.",
          hint: "Panel derecho → «Auto layout» (o Mayús+A).",
          done: (c) => nodeCount(c.doc, (n) => !!n.layout) > nodeCount(c.base, (n) => !!n.layout),
        },
      ],
      recap: ["Todo vive dentro de frames.", "Auto layout ordena los elementos y se adapta."],
    },
    {
      id: "ui-componentes",
      title: "Componentes y prototipo",
      minutes: 7,
      space: "ui",
      goal: "Reutilizar un botón como componente y conectar dos pantallas en un prototipo.",
      theory: [
        {
          title: "Diseña una vez, reutiliza",
          body: [
            "Un componente es un elemento maestro (un botón, una tarjeta). Sus instancias se actualizan solas si cambias el maestro: coherencia sin repetir trabajo.",
            "Un prototipo enlaza pantallas: «al tocar este botón, ir a la pantalla 2». Sirve para probar el flujo antes de programar.",
          ],
        },
      ],
      project: P("componentes", 1200, 800),
      steps: [
        {
          id: "frame",
          touch: "Usa Frame y luego Rectángulo en la barra izquierda.",
          sayTouch: "Dibuja una pantalla y un rectángulo dentro para el botón.",
          say: "Dibuja un frame y un rectángulo dentro para el botón.",
          hint: "F para el frame, R para el rectángulo.",
          done: (c) => nodeCount(c.doc, (n) => n.type === "frame") >= 1 && nodeCount(c.doc, (n) => n.type === "rect") >= 1,
        },
        {
          id: "comp",
          touch: "Panel derecho → «Componente».",
          sayTouch: "Selecciona el botón y conviértelo en componente desde el panel derecho.",
          via: "right",
          say: "Selecciona el botón y conviértelo en componente (Ctrl/⌘ Alt K).",
          hint: "Panel derecho → «Componente» → crear componente (o clic secundario).",
          done: (c) => Object.keys(c.doc.ui?.components ?? {}).length > Object.keys(c.base.ui?.components ?? {}).length,
        },
        {
          id: "inst",
          touch: "Abre el panel izquierdo → «Recursos» → Componentes.",
          via: "left",
          say: "Crea una instancia del componente desde Recursos.",
          hint: "Panel izquierdo → «Recursos» → Componentes → toca el componente.",
          done: grew((n) => n.type === "instance"),
        },
        {
          id: "proto",
          touch: "Toca «Prototipo» arriba y arrastra la flecha del botón hasta otra pantalla.",
          say: "Abre la pestaña Prototipo y conecta el botón a otra pantalla.",
          hint: "Pestaña «Prototipo»: arrastra la flecha del botón hasta otro frame.",
          done: (c) => nodes(c.doc).some((n) => n.interactions.length) && !nodes(c.base).some((n) => n.interactions.length),
        },
      ],
      recap: ["Los componentes mantienen coherencia.", "Las instancias se actualizan con el maestro.", "Los prototipos prueban el flujo."],
    },
  ],
};

export const marca: Course = {
  id: "marca",
  title: "Marca y contenido",
  space: "marca",
  level: "Principiante",
  blurb: "Paleta, tipografía y kit de marca; después, publicaciones coherentes para redes.",
  lessons: [
    {
      id: "marca-kit",
      title: "Tu kit de marca",
      minutes: 6,
      space: "marca",
      goal: "Definir colores y tipografías de una marca para reutilizarlos en todo.",
      theory: [
        {
          title: "Coherencia = reconocimiento",
          body: [
            "Una marca se reconoce por repetir lo mismo: unos pocos colores, dos tipografías (una para títulos y otra para texto) y un logo. El kit de marca los guarda juntos.",
            "Una buena paleta: un color principal, uno de apoyo y neutros. El resto sobra.",
          ],
          tip: "Regla 60-30-10: 60 % color dominante, 30 % secundario, 10 % acento.",
        },
      ],
      project: P("marca", 1200, 630),
      steps: [
        {
          id: "name",
          say: "Abre «Kit de marca» y ponle nombre a tu marca.",
          hint: "Pestaña «Kit de marca» → campo «Nombre de la marca».",
          target: '[data-testid="kit-name"] | [data-testid="brand-tab-kit"]',
          done: (c) => c.doc.brand?.name !== c.base.brand?.name,
        },
        {
          id: "color",
          say: "Añade un color a la paleta.",
          hint: "Botón «Agregar color».",
          target: '[data-testid="kit-add-color"] | [data-testid="brand-tab-kit"]',
          done: (c) => brandColors(c.doc) > brandColors(c.base),
        },
        {
          id: "font",
          target: '[data-testid="kit-font-heading"] | [data-testid="brand-tab-kit"]',
          say: "Elige otra tipografía para los títulos.",
          hint: "Desplegable «Tipografía de títulos».",
          done: (c) => J(c.doc.brand?.fonts) !== J(c.base.brand?.fonts),
        },
      ],
      recap: ["Pocos colores y dos tipografías dan coherencia.", "El kit se reutiliza en Contenido y UI."],
    },
    {
      id: "contenido-carrusel",
      title: "Carrusel para redes",
      minutes: 5,
      space: "contenido",
      goal: "Crear un carrusel de varias láminas con tu marca.",
      theory: [
        {
          title: "Contar en láminas",
          body: [
            "Un carrusel cuenta una historia en pasos: portada que engancha, contenido (una idea por lámina) y cierre con llamada a la acción.",
            "Mantén el mismo estilo en todas las láminas: así se siente una sola pieza.",
            "Un elemento que continúa de una lámina a otra invita a deslizar; una maestra repite tu logotipo o cuenta sin copiarlo a mano.",
          ],
        },
      ],
      project: P("carrusel", 1080, 1350),
      steps: [
        {
          id: "make",
          touch: "Abre el panel derecho (o izquierdo) → «Carrusel» y crea uno.",
          via: "right",
          say: "Crea un carrusel desde el panel de Contenido.",
          hint: "Sección «Carrusel» → botón «Crear carrusel».",
          target: '[data-testid="make-carousel"]',
          done: (c) => (c.doc.content?.carousels.length ?? 0) > (c.base.content?.carousels.length ?? 0),
        },
        {
          id: "edit",
          touch: "Toca la primera lámina y cambia el título en el panel de Textos.",
          via: "right",
          say: "Edita el título de la portada: cambia su texto.",
          hint: "Haz clic en la primera lámina y edita el texto del título en el panel.",
          done: changed((n, w) => n.kind === "text" && w.kind === "text" && n.text !== w.text),
        },
        {
          id: "cross",
          touch: "Abre el panel derecho → «Cruza entre láminas» y agrega una banda.",
          via: "right",
          say: "Une dos láminas: agrega un elemento que cruce entre ellas.",
          why: "Lo que continúa en la siguiente lámina invita a deslizar.",
          hint: "Panel derecho → «Cruza entre láminas» → Banda. Luego arrástrala sobre la lámina.",
          target: '[data-testid="span-add-banda"]',
          done: (c) => (c.doc.content?.carousels ?? []).some((x) => (x.span?.length ?? 0) > 0),
        },
        {
          id: "caption",
          touch: "En el panel derecho → «Publicación», escribe el texto.",
          via: "right",
          say: "Escribe el texto de la publicación.",
          hint: "Panel derecho → «Publicación» → Texto de la publicación.",
          target: '[data-testid="post-caption"]',
          done: (c) => (c.doc.content?.carousels ?? []).some((x) => (x.caption?.trim().length ?? 0) > 3),
        },
        {
          id: "preview",
          via: "right",
          say: "Abre la vista previa y desliza por las láminas.",
          hint: "Botón «Vista previa» (tecla P). Desliza con el ratón, el dedo o las flechas.",
          target: '[data-testid="stage-preview"]',
          manual: true,
          done: () => false,
        },
      ],
      recap: ["Portada, contenido y cierre estructuran la historia.", "Un estilo único une las láminas."],
    },
    {
      id: "contenido-perfil",
      title: "Planea tu perfil",
      minutes: 4,
      space: "contenido",
      goal: "Ver cómo se verá tu cuenta antes de publicar.",
      theory: [
        {
          title: "La cuadrícula también se diseña",
          body: [
            "Quien visita tu perfil ve muchas publicaciones a la vez: alterna fondos, colores y tipos para que respire.",
            "La cuadrícula recorta las portadas verticales: deja lo importante al centro.",
          ],
        },
      ],
      project: P("perfil", 1080, 1350),
      steps: [
        {
          id: "open",
          say: "Abre la vista «Perfil» de Contenido.",
          hint: "Botón «Perfil», arriba del lienzo.",
          target: '[data-testid="view-perfil"]',
          done: (c) => c.doc.content?.profile !== undefined,
          manual: true,
        },
        {
          id: "name",
          via: "left",
          say: "Escribe el nombre de tu cuenta.",
          hint: "Panel «Cuenta» → Nombre.",
          target: '[data-testid="profile-name"]',
          done: (c) => (c.doc.content?.profile?.name.trim().length ?? 0) > 1,
        },
        {
          id: "post",
          via: "left",
          say: "Agrega una publicación a la cuadrícula: un borrador del proyecto o una imagen importada.",
          hint: "Panel «Agregar» → toca un borrador, o «Importar imágenes».",
          target: '[data-testid="profile-import"]',
          done: (c) => (c.doc.content?.profile?.posts.length ?? 0) > 0,
        },
      ],
      recap: ["La cuadrícula es tu portada: ordénala antes de publicar.", "Revisa el recorte de cada reel."],
    },
    {
      id: "contenido-calendario",
      title: "Programa tu semana",
      minutes: 4,
      space: "contenido",
      goal: "Ponerle día y hora a una publicación y salir con todo listo para subirla.",
      theory: [
        {
          title: "Constancia antes que cantidad",
          body: [
            "Decide pocos días fijos y prepara las publicaciones con tiempo.",
            "Nada se publica solo: te avisa a la hora y te deja el paquete con las imágenes y el texto.",
          ],
        },
        {
          title: "Publicar desde Estudio (Mac y Windows)",
          body: [
            "Puedes publicar en Facebook, YouTube, Instagram (solo reels) y LinkedIn con tus propias cuentas. «Cuentas para publicar» trae la guía paso a paso.",
            "Antes de enviar revisas cuenta, red, quién lo verá y el contenido. Si hay un corte, Estudio comprueba o te pregunta: no repite solo.",
          ],
        },
      ],
      project: P("calendario", 1080, 1350),
      steps: [
        {
          id: "open",
          say: "Abre la vista «Calendario» de Contenido.",
          hint: "Botón «Calendario», arriba del lienzo.",
          target: '[data-testid="view-calendario"]',
          done: (c) => c.doc.content?.profile !== undefined,
          manual: true,
        },
        {
          id: "schedule",
          via: "left",
          say: "Elige un día y programa una publicación desde «Por programar». Si está vacío, importa una imagen.",
          hint: "Panel «Por programar» → toca una publicación.",
          target: '[aria-label="Por programar"]',
          done: (c) => !!c.doc.content?.profile?.posts.some((p) => p.at),
        },
        {
          id: "caption",
          via: "right",
          say: "Escribe el texto que va a acompañarla.",
          hint: "Panel «Publicación» → Texto de la publicación.",
          target: '[data-testid="cal-caption"]',
          done: (c) => !!(c.doc.content?.profile?.posts.some((p) => p.caption) || c.doc.content?.carousels.some((x) => x.caption)),
        },
        {
          id: "publish",
          via: "right",
          say: "Mira abajo cómo se publica en tu equipo: con «Cuentas para publicar» en Mac y Windows, o con el paquete manual.",
          hint: "Panel derecho → «Todo el calendario».",
          target: '[data-testid="cal-accounts"] | [data-testid="pub-unavailable"]',
          manual: true,
          done: () => false,
        },
      ],
      recap: ["En Mac y Windows, con la app cerrada avisa tu calendario: añade el archivo .ics.", "El paquete trae las imágenes, el texto y la ficha."],
    },
  ],
};

export const teoria: Course = {
  id: "teoria",
  title: "Fundamentos de diseño",
  space: "general",
  level: "Principiante",
  blurb: "Composición, color y tipografía con ejercicios cortos sobre una foto.",
  lessons: [
    {
      id: "teoria-composicion",
      title: "Composición: reglas de tercios",
      minutes: 5,
      space: "foto",
      goal: "Colocar el punto de interés donde el ojo lo busca.",
      theory: [
        {
          title: "Tercios y jerarquía",
          body: [
            "Divide la imagen en 3×3. Los puntos donde se cruzan las líneas son lugares fuertes para el sujeto principal; centrar todo suele verse estático.",
            "Deja espacio hacia donde mira o se mueve el sujeto, y usa un elemento dominante: si todo pesa igual, nada destaca.",
          ],
          tip: "Prueba: entrecierra los ojos. Lo que aún se ve es tu jerarquía.",
        },
      ],
      project: P("composición"),
      setup: withSunset(),
      steps: [
        {
          id: "grid",
          via: "menu",
          touch: "☰ → «Vista» → «Mostrar reglas y guías».",
          sayTouch: "Muestra las reglas: ☰ → Vista → Mostrar reglas y guías.",
          say: "Muestra reglas y guías: menú Vista → Mostrar reglas y guías (Ctrl/⌘ R).",
          hint: "Menú «Vista» → «Mostrar reglas y guías».",
          done: (c) => c.app.showRulers,
        },
        {
          id: "shape",
          touch: "Toca Formas y arrastra una forma pequeña cerca de 1/3 del ancho y del alto.",
          target: '[data-family="shape"]',
          say: "Dibuja una forma pequeña en un punto de tercio (a 1/3 del ancho y 1/3 del alto).",
          hint: "Pulsa U y arrastra: el ancho es 1200, así que 1/3 = 400; el alto es 800, 1/3 ≈ 267.",
          done: added("shape"),
        },
        {
          id: "text",
          touch: "Toca Texto y toca cerca de la forma.",
          target: '[data-family="text"]',
          say: "Añade un texto cerca de esa forma, alineado a ella.",
          hint: "T y clic cerca de la forma.",
          done: added("text"),
        },
      ],
      recap: ["Los tercios dan equilibrio dinámico.", "Un elemento dominante crea jerarquía."],
    },
    {
      id: "teoria-color",
      title: "Color: contraste y armonía",
      minutes: 5,
      space: "foto",
      goal: "Elegir colores que se lean y combinen.",
      theory: [
        {
          title: "Contraste y armonía",
          body: [
            "El contraste de claridad decide la legibilidad: texto oscuro sobre claro o al revés. El color por sí solo no basta: dos colores distintos con la misma claridad vibran y cansan.",
            "Armonías sencillas: análogos (vecinos en la rueda), complementarios (opuestos: azul y naranja) o monocromáticos (un tono en varias claridades).",
          ],
          tip: "Para un texto normal busca un contraste de al menos 4,5:1 (norma de accesibilidad).",
        },
      ],
      project: P("color"),
      setup: (d) => withRect(withSunset()(d) as StudioDocument, 300, 300, "#1d4ed8", 600, 200),
      steps: [
        {
          id: "fill",
          touch: "Toca la forma, abre el panel derecho y cambia «Relleno».",
          via: "right",
          say: "Cambia el color de la forma por su complementario (naranja frente al azul).",
          hint: "Selecciona la forma y cambia «Relleno».",
          done: changed((n, w) => n.kind === "shape" && w.kind === "shape" && n.fill !== w.fill),
        },
        {
          id: "text",
          touch: "Toca Texto, toca sobre la forma y escribe.",
          target: '[data-family="text"]',
          say: "Añade un texto y comprueba si se lee: ajusta su color hasta que contraste.",
          hint: "T, clic en la forma, escribe; cambia el color del texto.",
          done: added("text"),
        },
        {
          id: "opacity",
          touch: "Panel derecho → «Opacidad».",
          via: "right",
          say: "Prueba bajar la opacidad de la forma y observa cómo cambia el contraste.",
          hint: "Panel de capas → «Opacidad».",
          done: changed((n, w) => n.opacity < w.opacity),
        },
      ],
      recap: ["Contraste de claridad = legibilidad.", "Complementarios dan energía; análogos, calma."],
    },
    {
      id: "teoria-tipografia",
      title: "Tipografía: jerarquía",
      minutes: 5,
      space: "foto",
      goal: "Combinar tamaños y pesos para guiar la lectura.",
      theory: [
        {
          title: "Tres niveles bastan",
          body: [
            "Título (grande y grueso), subtítulo (mediano) y texto (pequeño). La diferencia clara entre niveles es lo que ordena la lectura.",
            "Usa como máximo dos familias tipográficas. Para variar, cambia tamaño o peso antes que añadir otra fuente.",
          ],
        },
      ],
      project: P("tipografía"),
      setup: withSunset(),
      steps: [
        {
          id: "t1",
          touch: "Toca Texto y escribe; en el panel derecho sube «Tamaño» y activa negrita.",
          via: "right",
          target: '[data-family="text"]',
          say: "Escribe un título grande y en negrita.",
          hint: "T, clic y escribe; sube el tamaño y activa negrita.",
          done: added("text"),
        },
        {
          id: "t2",
          touch: "Crea otro texto más pequeño.",
          target: '[data-family="text"]',
          say: "Añade un subtítulo más pequeño debajo.",
          hint: "Otro texto con tamaño menor.",
          done: (c) => c.doc.layers.filter((l) => l.kind === "text").length >= 2 && added("text")(c),
        },
        {
          id: "t3",
          touch: "Elige el subtítulo y cambia su color en el panel derecho.",
          via: "right",
          say: "Cambia el color del texto del subtítulo para darle menos peso que al título.",
          hint: "Selecciona el subtítulo y usa un color más suave.",
          done: changed((n, w) => n.kind === "text" && w.kind === "text" && n.color !== w.color),
        },
      ],
      recap: ["Tres niveles claros ordenan la lectura.", "Dos familias como máximo."],
    },
  ],
};
