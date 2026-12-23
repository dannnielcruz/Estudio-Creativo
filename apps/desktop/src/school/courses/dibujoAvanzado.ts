import type { Course, Step } from "../types";
import { added } from "../checks";
import { draw, paper, practice, review, t } from "./dibujoBase";
import { creditLine } from "../assets/credits";
import durero from "../assets/durero-trenzas.jpg";
import craneo from "../assets/craneo.jpg";
import cabeza from "../assets/cabeza.jpg";
import barba from "../assets/barba.jpg";
import calma from "../assets/contemplacion.jpg";
import manoLibro from "../assets/mano-libro.jpg";

const figure = (src: string, alt: string, file: string) =>
  `<figure><img src="${src}" alt="${alt}"/><figcaption>${creditLine(file)}</figcaption></figure>`;

/** Ruta de Dibujo, niveles 4 a 6: espacio, seres y composición con color. */

const layerStep: Step = {
  id: "layer",
  say: "Crea una capa nueva para la línea final.",
  hint: "Panel de capas → capa nueva.",
  via: "right",
  sayTouch: "Abre las capas y crea una capa nueva.",
  touch: "Panel derecho → Capas → capa nueva.",
  done: added("raster"),
};
const demo = (id: string) => t("Míralo paso a paso", [], { demo: id });

export const dibujo4: Course = {
  id: "dibujo4",
  title: "Dibujo 4: el espacio",
  space: "foto",
  level: "Intermedio",
  blurb: "Perspectiva de uno y dos puntos y profundidad por planos.",
  lessons: [
    {
      id: "dib-persp1",
      title: "Perspectiva de un punto",
      minutes: 12,
      space: "foto",
      goal: "Dibujar cajas que retroceden hacia un solo punto.",
      theory: [
        demo("dib-persp1"),
        t("El horizonte son tus ojos", [
          "Lo que está por encima del horizonte se ve desde abajo y lo que está por debajo, desde arriba. Las líneas que se alejan de ti se juntan en el punto de fuga.",
        ]),
      ],
      project: paper("un punto"),
      setup: practice((x, w, h) => {
        x.beginPath();
        x.moveTo(0, h * 0.42);
        x.lineTo(w, h * 0.42);
        x.stroke();
        x.beginPath();
        x.arc(w * 0.5, h * 0.42, 9, 0, 7);
        x.fill();
        x.strokeRect(w * 0.12, h * 0.6, 180, 180);
        x.strokeRect(w * 0.72, h * 0.12, 160, 120);
      }),
      steps: [
        draw("rays", "Une las esquinas de las dos caras con el punto de fuga.", 6, "Líneas suaves: son de construcción."),
        draw("backs", "Cierra cada caja con su cara del fondo.", 4, "Verticales y horizontales rectas."),
        draw("own", "Inventa una tercera caja: un mueble, un edificio.", 4, "Puede estar cruzando el horizonte."),
        review("¿las verticales siguen verticales y todo lo que se aleja va al mismo punto?"),
      ],
      recap: ["Un punto: miras de frente a una cara.", "El horizonte decide qué se ve."],
    },
    {
      id: "dib-persp2",
      title: "Perspectiva de dos puntos",
      minutes: 12,
      space: "foto",
      goal: "Dibujar un edificio visto desde una esquina.",
      theory: [
        demo("dib-persp2"),
        t("Cuándo usar dos puntos", ["Cuando ves una esquina en lugar de una cara. Cada grupo de líneas paralelas va a su propio punto."]),
      ],
      project: paper("dos puntos"),
      setup: practice((x, w, h) => {
        x.beginPath();
        x.moveTo(0, h * 0.4);
        x.lineTo(w, h * 0.4);
        x.stroke();
        for (const px of [20, w - 20]) {
          x.beginPath();
          x.arc(px, h * 0.4, 9, 0, 7);
          x.fill();
        }
        x.beginPath();
        x.moveTo(w * 0.5, h * 0.28);
        x.lineTo(w * 0.5, h * 0.82);
        x.stroke();
      }),
      steps: [
        draw("edges", "Desde los extremos de la arista, traza líneas a los dos puntos.", 4, "Dos arriba y dos abajo."),
        draw("sides", "Cierra los lados con dos verticales y completa el techo.", 4, "Verticales paralelas."),
        draw("windows", "Añade puertas y ventanas siguiendo las mismas fugas.", 6, "Cada borde superior e inferior va a su punto."),
        review("¿las ventanas se hacen más pequeñas al alejarse?"),
      ],
      recap: ["Cada dirección tiene su punto de fuga.", "Separa mucho los puntos para no deformar."],
    },
    {
      id: "dib-profundidad",
      title: "Profundidad por planos",
      minutes: 12,
      space: "foto",
      goal: "Crear distancia con tamaño, altura, superposición y tono.",
      theory: [
        demo("dib-profundidad"),
        t("Cuatro pistas de distancia", ["Más lejos se ve más pequeño, más alto, tapado por lo cercano y con menos contraste."]),
      ],
      project: paper("planos"),
      setup: practice((x, w, h) => {
        x.strokeRect(30, 30, w - 60, h - 60);
        x.fillText("fondo", 45, h * 0.3);
        x.fillText("plano medio", 45, h * 0.55);
        x.fillText("primer plano", 45, h * 0.85);
      }),
      steps: [
        draw("far", "Dibuja el fondo: montañas o edificios pequeños.", 4, "Con línea fina y poca presión."),
        draw("mid", "Añade el plano medio, tapando parte del fondo.", 4, "Un árbol, una casa."),
        draw("near", "Añade un primer plano grande y oscuro, cortado por el borde.", 4, "Hojas, una cerca, una figura."),
        review("¿se distinguen los tres planos sin explicarlo?"),
      ],
      recap: ["Tamaño, altura, superposición y tono.", "El primer plano puede salirse del cuadro."],
    },
  ],
};

/** La lección de figura y gesto vuelve cuando haya una lámina de dominio público que la enseñe bien. */
export const dibujo5: Course = {
  id: "dibujo5",
  title: "Dibujo 5: seres",
  space: "foto",
  level: "Intermedio",
  blurb: "Cabeza, expresiones, figura, manos y animales. No hay una sola forma correcta: practica con muchos cuerpos y estilos.",
  lessons: [
    {
      id: "dib-cabeza",
      title: "Construir una cabeza",
      minutes: 14,
      space: "foto",
      goal: "Armar una cabeza en tres cuartos a partir de una esfera.",
      theory: [
        demo("dib-cabeza"),
        {
          title: "Lo que hay debajo",
          body: ["De perfil se ve cuánto cráneo queda detrás de la oreja. De frente, las órbitas caen a media altura."],
          figure: figure(craneo, "Vistas lateral, frontal y superior de un cráneo", "craneo.jpg"),
        },
        t("Primero el volumen", [
          "El cráneo es casi una esfera; la mandíbula cuelga de ella. La línea central dice hacia dónde mira la cara.",
          "Las proporciones cambian con la edad y con cada persona: úsalas como punto de partida, no como regla.",
        ]),
      ],
      project: paper("cabeza"),
      setup: practice((x, w, h) => {
        x.beginPath();
        x.arc(w * 0.32, h * 0.4, 170, 0, 7);
        x.stroke();
        x.fillText("Sigue la demostración aquí", w * 0.2, h * 0.9);
        x.beginPath();
        x.arc(w * 0.72, h * 0.4, 140, 0, 7);
        x.stroke();
        x.fillText("Repite mirando a otro lado", w * 0.62, h * 0.9);
      }),
      steps: [
        draw("lines", "En la primera esfera: óvalo lateral, línea central y tres medidas.", 5, "Todo muy suave."),
        draw("jaw", "Dibuja la mandíbula y coloca ojos, nariz, boca y oreja.", 6, "Ojos a media altura de la cabeza."),
        draw("again", "Haz otra cabeza mirando al lado contrario.", 8, "Gira primero la línea central."),
        review("¿la línea central sigue la curva y los ojos quedan a la mitad?"),
      ],
      recap: ["Esfera, lados y mandíbula.", "La línea central da la dirección."],
    },
    {
      id: "dib-rostro",
      title: "Rostros y expresiones",
      minutes: 12,
      space: "foto",
      goal: "Dibujar caras distintas que transmitan emociones.",
      theory: [
        demo("dib-rostro"),
        {
          title: "Tres personas, tres cabezas",
          body: ["Compara ancho de cara, distancia entre ojos, largo de nariz y pelo. Dibuja lo que ves, no un molde."],
          figure:
            figure(cabeza, "Hombre joven de Holbein", "cabeza.jpg") +
            figure(barba, "Hombre con barba de Holbein", "barba.jpg") +
            figure(durero, "Joven con el cabello trenzado, de Durero", "durero-trenzas.jpg") +
            figure(calma, "Mujer de Le Brun", "contemplacion.jpg"),
        },
        t("Las cejas y los ojos cuentan la emoción", [
          "Cambia cejas, párpados y boca juntos. Mírate en un espejo y exagera un poco.",
          "Caras redondas, cuadradas o largas, narices y ojos diversos: la variedad hace personajes reconocibles.",
        ]),
      ],
      project: paper("expresiones"),
      setup: practice((x, w, h) => {
        ["calma", "alegría", "tristeza", "sorpresa"].forEach((name, i) => {
          x.beginPath();
          x.ellipse(w * (0.15 + i * 0.235), h * 0.45, 110, 135, 0, 0, 7);
          x.stroke();
          x.fillText(name, w * (0.15 + i * 0.235) - 40, h * 0.75);
        });
      }),
      steps: [
        draw("calm", "Dibuja una cara en calma en el primer óvalo.", 5, "Cejas rectas y boca suave."),
        draw("joy", "Alegría en el segundo y tristeza en el tercero.", 10, "Fíjate en la dirección de las cejas."),
        draw("surprise", "Sorpresa en el cuarto, con otra forma de cara.", 5, "Ojos y boca abiertos."),
        review("¿se entiende cada emoción tapando la boca?"),
      ],
      recap: ["Cejas, ojos y boca cambian juntos.", "Cada personaje tiene su propia forma de cara."],
    },
    {
      id: "dib-figura",
      title: "La figura en movimiento",
      minutes: 16,
      space: "foto",
      goal: "Construir un cuerpo con gesto, masas y peso.",
      theory: [
        demo("dib-figura"),
        t("Primero el gesto, después el cuerpo", [
          "La línea de acción cuenta qué hace la persona. Sobre ella van tres masas: cabeza, caja del pecho y pelvis.",
          "Cada cuerpo es distinto: cambia anchos, largos y volúmenes según a quién mires. No hay una proporción correcta única.",
        ]),
        t("Dónde está el peso", [
          "Si una pierna sostiene, su cadera sube y el hombro de ese lado suele bajar. La plomada desde el cuello cae cerca del pie de apoyo.",
        ]),
      ],
      project: paper("figura"),
      setup: practice((x, w, h) => {
        x.beginPath();
        x.moveTo(w * 0.1, h * 0.86);
        x.lineTo(w * 0.9, h * 0.86);
        x.stroke();
        x.fillText("Gesto rápido", w * 0.2, h * 0.93);
        x.fillText("Con masas y peso", w * 0.62, h * 0.93);
      }),
      steps: [
        draw("gesture", "Haz tres líneas de acción de poses distintas.", 3, "Un solo trazo largo cada una."),
        draw("masses", "Sobre una de ellas añade cabeza, pecho, pelvis y los ejes.", 6, "Inclina cada masa por separado."),
        draw("limbs", "Completa brazos y piernas y repasa el contorno.", 8, "Marca las articulaciones antes del contorno."),
        review("¿se entiende hacia dónde carga el peso?"),
      ],
      recap: ["Gesto, masas y peso, en ese orden.", "Cada cuerpo tiene sus propias proporciones."],
    },
    {
      id: "dib-manos",
      title: "Manos sin miedo",
      minutes: 15,
      space: "foto",
      goal: "Construir una mano con un bloque, una cuña y cilindros.",
      theory: [
        demo("dib-manos"),
        {
          title: "Sujetar un objeto",
          body: ["Primero el objeto como caja; después los dedos que lo rodean. Los que quedan detrás también existen."],
          figure: figure(manoLibro, "Dos manos apoyadas sobre un libro, de Durero", "mano-libro.jpg"),
        },
        t("Tienes la mejor modelo", [
          "Usa tu mano libre como referencia. Primero el bloque de la palma, luego el pulgar y al final los dedos.",
          "Las manos cambian mucho: largas, cortas, anchas, con arrugas. Dibuja varias.",
        ]),
      ],
      project: paper("manos"),
      setup: practice((x, w, h) => {
        x.strokeRect(w * 0.14, h * 0.45, 200, 210);
        x.fillText("palma", w * 0.14, h * 0.45 - 12);
        x.fillText("Aquí: otros gestos de tu mano", w * 0.55, 60);
      }),
      steps: [
        draw("thumb", "Añade la cuña y los dos tramos del pulgar.", 4, "Nace abajo, al costado de la palma."),
        draw("fingers", "Traza el arco de nudillos y cuatro dedos en tres tramos.", 9, "El medio es el más largo."),
        draw("poses", "Dibuja dos gestos más mirando tu mano.", 10, "Puño, señalar, sostener un lápiz."),
        review("¿los dedos tienen largos distintos y el pulgar sale del costado?"),
      ],
      recap: ["Bloque, cuña y cilindros.", "Los nudillos forman un arco."],
    },
    {
      id: "dib-animales",
      title: "Animales con tres masas",
      minutes: 12,
      space: "foto",
      goal: "Construir un animal de cuatro patas.",
      theory: [
        demo("dib-animales"),
        t("Misma idea, otro cuerpo", ["Cabeza, pecho y cadera. Cambiando tamaños y distancias pasas de un gato a un caballo."]),
      ],
      project: paper("animales"),
      setup: practice((x, w, h) => {
        x.beginPath();
        x.moveTo(40, h * 0.85);
        x.lineTo(w - 40, h * 0.85);
        x.stroke();
        x.fillText("suelo", 40, h * 0.9);
      }),
      steps: [
        draw("masses", "Dibuja las tres masas sobre el suelo.", 3, "Deja espacio para las patas."),
        draw("body", "Une con lomo y barriga y baja las patas hasta el suelo.", 6, "Marca las articulaciones."),
        draw("details", "Añade cabeza, orejas y cola con carácter.", 5, "Exagera lo que lo distingue."),
        review("¿se reconoce qué animal es por la silueta?"),
      ],
      recap: ["Tres masas y patas con articulaciones.", "La silueta identifica al animal."],
    },
  ],
};

export const dibujo6: Course = {
  id: "dibujo6",
  title: "Dibujo 6: composición y color",
  space: "foto",
  level: "Intermedio",
  blurb: "Miniaturas, entintado, color plano y tu primera ilustración completa.",
  lessons: [
    {
      id: "dib-miniaturas",
      title: "Miniaturas y encuadre",
      minutes: 10,
      space: "foto",
      goal: "Probar ideas en pequeño antes de dibujar en grande.",
      theory: [
        demo("dib-miniaturas"),
        t("Cinco malas ideas llevan a una buena", [
          "Cada miniatura toma un minuto. Cambia el punto de vista, la distancia y el lugar del sujeto.",
        ]),
      ],
      project: paper("miniaturas"),
      setup: practice((x) => {
        for (let i = 0; i < 6; i++) x.strokeRect(60 + (i % 3) * 380, 90 + Math.floor(i / 3) * 340, 320, 240);
      }),
      steps: [
        draw("three", "Llena tres recuadros con la misma escena vista distinto.", 9, "Solo formas grandes."),
        draw("more", "Haz tres más: muy cerca, desde arriba y desde abajo.", 9, "Arriésgate."),
        draw("pick", "Marca tu favorita con un círculo.", 1, "La que se entienda más rápido."),
        review("¿puedes decir por qué funciona la elegida?"),
      ],
      recap: ["Pensar en pequeño sale barato.", "El sujeto rara vez va al centro."],
    },
    {
      id: "dib-color",
      title: "Entintado y color plano",
      minutes: 14,
      space: "foto",
      goal: "Terminar un dibujo con línea limpia, color y sombra en capas.",
      theory: [
        demo("dib-color"),
        t("Cada cosa en su capa", ["Línea arriba, sombra en medio y color abajo. Así corriges una sin romper las otras."]),
      ],
      project: paper("color"),
      setup: practice((x, w, h) => {
        x.beginPath();
        x.arc(w * 0.5, h * 0.5, 240, 0, 7);
        x.stroke();
      }),
      steps: [
        draw("ink", "Entinta un personaje o una fruta dentro del círculo.", 6, "Línea gruesa por fuera, fina por dentro."),
        {
          ...layerStep,
          say: "Crea una capa nueva para el color y bájala bajo la línea.",
          hint: "Capa nueva y flecha «bajar» en el panel de capas.",
        },
        draw("flat", "Pinta el color plano con un pincel grande.", 4, "Elige el color en la barra de colores."),
        draw("shade", "Añade la sombra con el mismo color, más oscuro.", 2, "Del lado contrario a la luz."),
        review("¿el color respeta la línea y la sombra usa un solo lado?"),
      ],
      recap: ["Capas separadas para línea, color y sombra.", "La sombra es color, no negro."],
    },
    {
      id: "dib-final",
      title: "Proyecto: ilustración completa",
      minutes: 30,
      space: "foto",
      goal: "Reunir lo aprendido en una ilustración original para tu portafolio.",
      theory: [
        demo("dib-final"),
        t("Tu encargo", ["Dibuja un personaje original en un lugar. Define en una frase quién es y qué hace antes de empezar."]),
      ],
      project: paper("ilustración"),
      setup: practice((x, w, h) => {
        x.strokeRect(40, 60, 300, 220);
        x.fillText("Miniatura", 40, 45);
        x.strokeRect(380, 40, w - 420, h - 80);
      }),
      steps: [
        draw("thumb", "Haz la miniatura de tu idea.", 3, "Sujeto, fondo y luz."),
        draw("sketch", "Construye en grande con formas suaves.", 8, "Comprueba proporciones."),
        layerStep,
        draw("line", "Traza la línea final.", 8, "Oculta después la guía si te estorba."),
        draw("color", "Da color y sombras.", 5, "Primero planos, luego volumen."),
        {
          id: "save",
          say: "Guarda el proyecto: es tu primera ilustración de portafolio.",
          hint: "Ctrl/⌘ S, o Archivo → Guardar.",
          via: "menu",
          sayTouch: "Guarda desde ☰ → Guardar.",
          manual: true,
          done: () => false,
        },
      ],
      recap: ["Miniatura, construcción, línea y color.", "Terminar enseña más que repetir bocetos."],
    },
  ],
};
