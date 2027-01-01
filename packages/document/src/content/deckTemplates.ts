/**
 * Plantillas de presentación (ADR 0124), de diseño propio. Cada una tiene su propia composición y toma los colores,
 * las tipografías y el logotipo de la marca. El resultado son láminas normales, iguales a las hechas a mano.
 */
import { uid } from "../ids";
import type { StudioDocument } from "../types";
import { brandOf, brandRoles, contrastRatio, textOn, type BrandKit, type BrandRoles } from "./brand";
import { IMAGE_SLOT, SLIDE_SIZE, addDeck, deckById, insertSlide, mark, type Deck, type Sheet } from "./decks";

export type DeckTemplateId = "propuesta" | "pitch" | "portafolio" | "resultados" | "lanzamiento" | "taller";

const W = SLIDE_SIZE.width, H = SLIDE_SIZE.height, M = 140;

interface Ctx {
  s: Sheet; doc: StudioDocument; kit: BrandKit; c: BrandRoles;
  /** Fondo y tinta claros de la marca, con contraste asegurado. */
  bg: string; ink: string;
  /** Título (fuente de títulos, negrita) y texto corriente. Devuelven la altura ocupada. */
  h(value: string, x: number, y: number, w: number, size: number, color: string, align?: "left" | "center" | "right"): number;
  p(value: string, x: number, y: number, w: number, size: number, color: string, align?: "left" | "center" | "right"): number;
  /** Color de acento que se lee sobre `over`; si no, la tinta que corresponda. */
  on(color: string, over: string): string;
  fill(color: string): void;
  box(x: number, y: number, w: number, h: number, fill: string, radius?: number, opacity?: number, name?: string): void;
  dot(x: number, y: number, d: number, fill: string, opacity?: number): void;
  slot(x: number, y: number, w: number, h: number, radius?: number): void;
  logo(x: number, y: number, w: number, h: number, color: string): void;
}

interface Page { name: string; build(c: Ctx): void }
export interface DeckTemplate { id: DeckTemplateId; name: string; hint: string; pages: Page[] }

const P = (name: string, build: Page["build"]): Page => ({ name, build });
const three = <T,>(list: T[], f: (item: T, x: number, w: number, i: number) => void, gap = 48, left = M, total = W - 2 * M) => {
  const w = (total - gap * (list.length - 1)) / list.length;
  list.forEach((item, i) => f(item, left + i * (w + gap), w, i));
};

// ---------- Propuesta: fondo claro y una columna de color ----------
const side = (c: Ctx, title: string, kicker: string) => {
  c.fill(c.bg); c.box(0, 0, 36, H, c.c.primary, 0, 1, "Columna");
  c.p(kicker.toUpperCase(), M, 100, 900, 24, c.on(c.c.primary, c.bg));
  c.h(title, M, 140, W - 2 * M, 76, c.ink);
};
const propuesta: DeckTemplate = {
  id: "propuesta", name: "Propuesta a un cliente", hint: "Reto, solución, plazos e inversión",
  pages: [
    P("Portada", (c) => {
      c.fill(c.bg); c.box(0, 0, 720, H, c.c.primary, 0, 1, "Columna"); c.dot(120, 760, 520, c.c.secondary, 0.5); c.dot(-180, -180, 440, c.c.accent, 0.55);
      c.logo(M - 40, 420, 500, 240, textOn(c.c.primary));
      c.p("PROPUESTA", 840, 330, 940, 30, c.on(c.c.primary, c.bg)); c.h("Nombre del proyecto", 840, 390, 940, 104, c.ink);
      c.box(840, 700, 140, 10, c.c.accent, 5); c.p("Preparada para: Nombre del cliente", 840, 750, 940, 34, c.ink); c.p("Mes y año", 840, 810, 940, 28, c.ink);
    }),
    P("El reto", (c) => {
      side(c, "El reto", "01 · Punto de partida");
      c.h("Qué necesita resolver el cliente, dicho en una sola frase.", M, 340, 820, 52, c.ink);
      three(["Lo que hoy frena el avance.", "A quién afecta y cómo.", "Qué pasa si no se atiende."], (t, _x, _w, i) => {
        const y = 340 + i * 200; c.box(1100, y, 680, 164, c.c.primary, 24, 0.1, "Tarjeta"); c.dot(1140, y + 50, 64, c.c.primary);
        c.h(String(i + 1), 1140, y + 62, 64, 32, textOn(c.c.primary), "center"); c.p(t, 1240, y + 60, 520, 30, c.ink);
      });
    }),
    P("La propuesta", (c) => {
      side(c, "Lo que proponemos", "02 · Solución");
      three([["Estrategia", "Definimos objetivos, público y mensaje."], ["Diseño", "Creamos las piezas y las ajustamos contigo."], ["Entrega", "Archivos listos, guía de uso y acompañamiento."]], ([t, d], x, w, i) => {
        c.box(x, 340, w, 560, "#ffffff", 28, 1, "Tarjeta"); c.box(x, 340, w, 16, [c.c.primary, c.c.secondary, c.c.accent][i], 8, 1, "Banda");
        c.h(`0${i + 1}`, x + 48, 420, w - 96, 72, c.on(c.c.primary, "#ffffff")); c.h(t, x + 48, 560, w - 96, 48, "#16141c"); c.p(d, x + 48, 650, w - 96, 32, "#16141c");
      });
    }),
    P("Plazos", (c) => {
      side(c, "Cómo y cuándo", "03 · Plazos");
      c.box(M, 556, W - 2 * M, 8, c.ink, 4, 0.2, "Línea de tiempo");
      three([["Semana 1", "Arranque y brief"], ["Semana 2", "Primera propuesta"], ["Semana 3", "Ajustes"], ["Semana 4", "Entrega final"]], ([t, d], x, w, i) => {
        c.dot(x, 530, 60, i === 3 ? c.c.accent : c.c.primary); c.h(t, x, 420, w, 44, c.ink); c.p(d, x, 640, w - 20, 32, c.ink);
      });
    }),
    P("Inversión", (c) => {
      side(c, "Inversión", "04 · Presupuesto");
      [["Estrategia y planeación", "$ 0,000"], ["Diseño de piezas", "$ 0,000"], ["Adaptaciones y entrega", "$ 0,000"]].forEach(([t, v], i) => {
        const y = 340 + i * 110; c.p(t, M, y, 800, 36, c.ink); c.h(v, 800, y, 340, 36, c.ink, "right"); c.box(M, y + 76, 1000, 2, c.ink, 0, 0.2, "Filete");
      });
      c.box(1240, 320, 540, 520, c.c.dark, 32, 1, "Total"); c.p("Total", 1300, 400, 420, 34, textOn(c.c.dark)); c.h("$ 0,000", 1300, 470, 420, 104, textOn(c.c.dark));
      c.p("Incluye dos rondas de cambios.\nVigencia: 30 días.", 1300, 660, 420, 28, textOn(c.c.dark));
    }),
    P("Siguientes pasos", (c) => {
      c.fill(c.c.primary); c.dot(1300, -260, 900, c.c.secondary, 0.45); const on = textOn(c.c.primary);
      c.h("¿Empezamos?", M, 300, 1400, 150, on); c.p("1. Confirma la propuesta.\n2. Agendamos la junta de arranque.\n3. Recibes el calendario del proyecto.", M, 530, 1100, 40, on);
      c.p("correo@tumarca.com · 000 000 0000", M, 900, 1100, 32, on);
    }),
  ],
};

// ---------- Pitch: oscuro y letra grande ----------
const night = (c: Ctx, kicker: string) => {
  c.fill(c.c.dark); c.box(M, 110, 56, 8, c.c.accent, 4); c.p(kicker.toUpperCase(), M + 80, 98, 900, 26, textOn(c.c.dark));
};
const pitch: DeckTemplate = {
  id: "pitch", name: "Presentar un negocio", hint: "Problema, solución, mercado y equipo",
  pages: [
    P("Portada", (c) => {
      const on = textOn(c.c.dark); c.fill(c.c.dark); c.dot(1150, 160, 1100, c.c.primary, 0.85); c.dot(1500, 620, 520, c.c.secondary, 0.9); c.dot(1080, 180, 220, c.c.accent);
      c.logo(M - 30, 90, 300, 150, on); c.h("La idea en pocas palabras", M, 400, 1000, 130, on); c.p("Qué hace tu negocio y para quién.", M, 800, 940, 40, on);
    }),
    P("Problema", (c) => {
      night(c, "El problema"); const on = textOn(c.c.dark);
      c.h("7 de cada 10", M, 300, 1600, 220, c.on(c.c.accent, c.c.dark)); c.h("personas pierden tiempo en esto cada semana.", M, 580, 1300, 68, on);
      c.p("Fuente del dato", M, 930, 900, 26, on);
    }),
    P("Solución", (c) => {
      night(c, "La solución"); const on = textOn(c.c.dark);
      c.h("Así lo resolvemos", M, 260, 760, 84, on); c.p("Explica tu producto como se lo contarías a alguien que no lo conoce.\n\n• Más rápido\n• Más fácil\n• Más barato", M, 520, 740, 36, on);
      c.slot(1000, 180, 780, 720, 32);
    }),
    P("Mercado", (c) => {
      night(c, "La oportunidad"); const on = textOn(c.c.dark);
      c.h("Un mercado que crece", M, 220, 1500, 84, on);
      three([["12 M", "clientes posibles"], ["35 %", "de crecimiento al año"], ["$ 80", "de compra promedio"]], ([n, t], x, w, i) => {
        c.box(x, 460, w, 8, [c.c.primary, c.c.secondary, c.c.accent][i], 4); c.h(n, x, 520, w, 150, on); c.p(t, x, 730, w, 36, on);
      });
    }),
    P("Modelo", (c) => {
      night(c, "Cómo ganamos dinero"); const on = textOn(c.c.dark);
      c.h("Tres fuentes de ingreso", M, 220, 1500, 84, on);
      three([["Venta directa", "Lo principal que vendes y a qué precio."], ["Suscripción", "El ingreso que se repite cada mes."], ["Servicios", "Lo que sumas alrededor del producto."]], ([t, d], x, w, i) => {
        const bg = [c.c.primary, c.c.secondary, c.c.accent][i]; c.box(x, 440, w, 440, bg, 32, 1, "Tarjeta"); c.h(t, x + 44, 500, w - 88, 48, textOn(bg)); c.p(d, x + 44, 660, w - 88, 32, textOn(bg));
      });
    }),
    P("Equipo", (c) => {
      night(c, "Quiénes somos"); const on = textOn(c.c.dark);
      c.h("El equipo", M, 220, 1500, 84, on);
      three(["Dirección", "Diseño", "Ventas"], (role, x, w, i) => {
        c.dot(x + w / 2 - 150, 420, 300, [c.c.primary, c.c.secondary, c.c.accent][i]); c.h("Nombre", x, 770, w, 48, on, "center"); c.p(role, x, 850, w, 32, on, "center");
      });
    }),
    P("Cierre", (c) => {
      c.fill(c.c.primary); const on = textOn(c.c.primary); c.dot(-300, 560, 900, c.c.secondary, 0.5);
      c.h("Buscamos aliados", M, 340, W - 2 * M, 140, on, "center"); c.p("Qué pides y para qué lo usarás.", M, 540, W - 2 * M, 44, on, "center"); c.p("correo@tumarca.com", M, 760, W - 2 * M, 40, on, "center");
    }),
  ],
};

// ---------- Portafolio: la imagen primero ----------
const caption = (c: Ctx, n: string, title: string, text: string, left: boolean) => {
  c.fill("#ffffff"); const x = left ? 90 : 1350;
  c.slot(left ? 700 : 0, 0, 1220, H);
  c.p(n, x, 200, 480, 30, c.on(c.c.primary, "#ffffff")); c.h(title, x, 260, 480, 72, "#16141c"); c.box(x, 500, 100, 8, c.c.accent, 4);
  c.p(text, x, 550, 480, 30, "#16141c");
};
const portafolio: DeckTemplate = {
  id: "portafolio", name: "Portafolio", hint: "Proyectos con fotos grandes",
  pages: [
    P("Portada", (c) => {
      c.fill("#ffffff"); c.slot(760, 0, 1160, H); c.logo(M - 40, 100, 300, 140, "#16141c");
      c.h("Portafolio", M, 420, 620, 108, "#16141c"); c.box(M, 600, 120, 10, c.c.accent, 5); c.p("Nombre · Especialidad · Año", M, 660, 600, 34, "#16141c");
    }),
    P("Sobre mí", (c) => {
      c.fill(c.bg); c.slot(M, 230, 620, 620, 310);
      c.h("Hola, soy…", 900, 260, 880, 96, c.ink); c.p("Cuenta en tres líneas qué haces, para quién y qué te distingue.", 900, 420, 820, 40, c.ink);
      c.p("Identidad · Fotografía · Video · Web", 900, 700, 880, 32, c.on(c.c.primary, c.bg));
    }),
    P("Proyecto 1", (c) => caption(c, "PROYECTO 01", "Nombre del proyecto", "El encargo, lo que hiciste y el resultado.", true)),
    P("Proyecto 2", (c) => caption(c, "PROYECTO 02", "Nombre del proyecto", "El encargo, lo que hiciste y el resultado.", false)),
    P("Galería", (c) => {
      c.fill("#ffffff"); c.h("Más trabajo", M, 90, 1500, 64, "#16141c");
      three([1, 2, 3], (_n, x, w) => c.slot(x, 230, w, 700, 12), 32);
    }),
    P("Contacto", (c) => {
      c.fill(c.c.dark); const on = textOn(c.c.dark);
      c.h("Trabajemos juntos", M, 360, W - 2 * M, 120, on, "center"); c.box(W / 2 - 70, 560, 140, 10, c.c.accent, 5);
      c.p("correo@tumarca.com\n@tumarca", M, 640, W - 2 * M, 40, on, "center");
    }),
  ],
};

// ---------- Resultados: tarjetas y gráfica ----------
const sheet = (c: Ctx, title: string, kicker: string) => {
  c.fill(c.bg); c.p(kicker.toUpperCase(), M, 90, 900, 24, c.on(c.c.primary, c.bg)); c.h(title, M, 130, W - 2 * M, 72, c.ink); c.box(M, 260, W - 2 * M, 2, c.ink, 0, 0.2, "Filete");
};
const resultados: DeckTemplate = {
  id: "resultados", name: "Informe de resultados", hint: "Cifras, gráfica y siguientes metas",
  pages: [
    P("Portada", (c) => {
      const on = textOn(c.c.dark); c.fill(c.c.dark);
      [380, 540, 450, 700, 860].forEach((h, i) => c.box(1060 + i * 150, H - h, 110, h, i === 4 ? c.c.accent : c.c.primary, 12, i === 4 ? 1 : 0.45 + i * 0.12, `Barra ${i + 1}`));
      c.logo(M - 30, 90, 300, 140, on); c.h("Informe de resultados", M, 400, 860, 100, on); c.p("Periodo: enero – marzo", M, 700, 860, 36, on);
    }),
    P("Resumen", (c) => {
      sheet(c, "El periodo en cuatro cifras", "Resumen");
      three([["128 K", "personas alcanzadas", "+24 %"], ["3,420", "visitas al sitio", "+12 %"], ["286", "clientes nuevos", "+8 %"], ["$ 94 K", "en ventas", "+17 %"]], ([n, t, d], x, w) => {
        c.box(x, 340, w, 460, "#ffffff", 28, 1, "Tarjeta"); c.h(n, x + 36, 420, w - 72, 76, "#16141c"); c.p(t, x + 36, 540, w - 72, 28, "#16141c");
        c.box(x + 36, 680, 160, 64, c.c.primary, 32, 0.14, "Variación"); c.h(d, x + 36, 694, 160, 28, c.on(c.c.primary, "#ffffff"), "center");
      }, 36);
      c.p("Comparado con el periodo anterior.", M, 880, 1200, 26, c.ink);
    }),
    P("Ventas por mes", (c) => {
      sheet(c, "Ventas por mes", "Tendencia");
      c.box(M, 880, W - 2 * M, 3, c.ink, 0, 0.4, "Eje");
      [["Ene", 230, "$ 24 K"], ["Feb", 320, "$ 30 K"], ["Mar", 450, "$ 40 K"]].forEach(([m, h, v], i) => {
        const x = 260 + i * 520, top = 880 - (h as number);
        c.box(x, top, 300, h as number, i === 2 ? c.c.primary : c.c.secondary, 12, 1, `Barra ${m}`); c.h(v as string, x, top - 62, 300, 36, c.ink, "center"); c.p(m as string, x, 910, 300, 30, c.ink, "center");
      });
    }),
    P("Logros y pendientes", (c) => {
      sheet(c, "Qué salió bien y qué falta", "Balance");
      three([["Logros", "• Campaña de lanzamiento a tiempo\n• Nuevo sitio publicado\n• Más respuestas en redes"], ["Por mejorar", "• Tiempo de entrega\n• Seguimiento a prospectos\n• Calendario de contenido"]], ([t, d], x, w, i) => {
        c.box(x, 320, w, 620, "#ffffff", 28, 1, "Tarjeta"); c.box(x + 48, 380, 80, 12, i ? c.c.accent : c.c.primary, 6); c.h(t, x + 48, 420, w - 96, 48, "#16141c"); c.p(d, x + 48, 540, w - 96, 34, "#16141c");
      });
    }),
    P("Metas", (c) => {
      sheet(c, "Metas del siguiente periodo", "Lo que sigue");
      [["Alcance", "Llegar a 160 K personas"], ["Ventas", "Cerrar $ 110 K"], ["Servicio", "Responder en menos de un día"]].forEach(([t, d], i) => {
        const y = 320 + i * 210; c.box(M, y, 24, 160, [c.c.primary, c.c.secondary, c.c.accent][i], 12); c.h(t, M + 70, y + 20, 500, 52, c.ink); c.p(d, M + 70, y + 98, 1400, 36, c.ink);
      });
    }),
    P("Cierre", (c) => {
      c.fill(c.c.primary); const on = textOn(c.c.primary); c.h("Gracias", M, 390, W - 2 * M, 170, on, "center"); c.p("¿Preguntas?", M, 640, W - 2 * M, 48, on, "center");
    }),
  ],
};

// ---------- Lanzamiento: círculos y color pleno ----------
const lanzamiento: DeckTemplate = {
  id: "lanzamiento", name: "Lanzamiento de producto", hint: "Qué es, funciones, precios y fecha",
  pages: [
    P("Portada", (c) => {
      const on = textOn(c.c.primary); c.fill(c.c.primary); c.dot(W / 2 - 620, -700, 1240, c.c.secondary, 0.4);
      c.logo(W / 2 - 170, 80, 340, 160, on); c.p("YA CASI ESTÁ AQUÍ", M, 360, W - 2 * M, 32, on, "center"); c.h("Nombre del producto", M, 430, W - 2 * M, 140, on, "center");
      c.box(W / 2 - 180, 720, 360, 110, c.c.accent, 55, 1, "Botón"); c.h("Conócelo", W / 2 - 180, 756, 360, 40, textOn(c.c.accent), "center");
    }),
    P("Qué es", (c) => {
      c.fill(c.bg); c.dot(940, 90, 900, c.c.secondary, 0.22); c.slot(1070, 220, 640, 640, 320);
      c.h("Qué es y por qué importa", M, 300, 780, 92, c.ink); c.p("Describe el producto en dos frases y el cambio que hace en la vida de quien lo usa.", M, 600, 760, 40, c.ink);
    }),
    P("Funciones", (c) => {
      c.fill(c.bg); c.h("Lo que incluye", M, 110, W - 2 * M, 80, c.ink, "center");
      ["Primera función", "Segunda función", "Tercera función", "Cuarta función"].forEach((t, i) => {
        const x = M + (i % 2) * 836, y = 290 + Math.floor(i / 2) * 340, col = [c.c.primary, c.c.secondary, c.c.accent, c.c.dark][i];
        c.box(x, y, 804, 300, "#ffffff", 32, 1, "Tarjeta"); c.dot(x + 48, y + 56, 120, col); c.h(String(i + 1), x + 48, y + 84, 120, 52, textOn(col), "center");
        c.h(t, x + 210, y + 76, 550, 44, "#16141c"); c.p("Explica qué resuelve en una línea o dos.", x + 210, y + 150, 540, 30, "#16141c");
      });
    }),
    P("Precios", (c) => {
      c.fill(c.bg); c.h("Elige tu plan", M, 110, W - 2 * M, 80, c.ink, "center");
      three([["Básico", "$ 19", "Para empezar"], ["Completo", "$ 39", "El más elegido"], ["Equipo", "$ 89", "Hasta 5 personas"]], ([t, v, d], x, w, i) => {
        const hot = i === 1, bg = hot ? c.c.primary : "#ffffff", fg = hot ? textOn(c.c.primary) : "#16141c";
        c.box(x, hot ? 280 : 320, w, hot ? 680 : 600, bg, 36, 1, "Plan"); c.h(t, x, 390, w, 48, fg, "center"); c.h(v, x, 500, w, 130, fg, "center"); c.p(d, x, 700, w, 32, fg, "center");
      });
    }),
    P("Fecha", (c) => {
      c.fill(c.c.dark); const on = textOn(c.c.dark);
      c.dot(W / 2 - 510, 30, 1020, c.c.primary, 0.55); c.p("DISPONIBLE EL", M, 340, W - 2 * M, 36, on, "center"); c.h("14 de marzo", M, 440, W - 2 * M, 150, on, "center"); c.p("tumarca.com", M, 700, W - 2 * M, 44, on, "center");
    }),
    P("Cierre", (c) => {
      c.fill(c.c.accent); const on = textOn(c.c.accent); c.h("Aparta el tuyo", M, 380, W - 2 * M, 150, on, "center"); c.p("Escríbenos o entra al sitio.", M, 610, W - 2 * M, 44, on, "center"); c.logo(W / 2 - 170, 800, 340, 160, on);
    }),
  ],
};

// ---------- Taller: agenda y ejercicio ----------
const lesson = (c: Ctx, title: string, n: string) => {
  c.fill(c.bg); c.box(0, 0, W, 240, c.c.secondary, 0, 1, "Cabecera"); const on = textOn(c.c.secondary);
  c.h(title, M, 80, 1400, 80, on); c.h(n, 1500, 80, 280, 80, on, "right");
};
const taller: DeckTemplate = {
  id: "taller", name: "Clase o taller", hint: "Agenda, concepto, ejercicio y resumen",
  pages: [
    P("Portada", (c) => {
      c.fill(c.c.secondary); c.box(M, 140, W - 2 * M, 800, c.bg, 40, 1, "Tarjeta"); c.dot(1420, 60, 260, c.c.accent); c.dot(1660, 850, 180, c.c.primary);
      c.logo(M + 80, 200, 280, 130, c.ink); c.p("TALLER", M + 100, 420, 900, 32, c.on(c.c.primary, c.bg)); c.h("Título de la sesión", M + 100, 480, 1400, 110, c.ink); c.p("Imparte: Nombre · Fecha", M + 100, 780, 1200, 36, c.ink);
    }),
    P("Agenda", (c) => {
      lesson(c, "Agenda", "01");
      [["10:00", "Bienvenida y objetivos"], ["10:15", "Conceptos clave"], ["11:00", "Ejercicio práctico"], ["11:45", "Preguntas y cierre"]].forEach(([t, d], i) => {
        const y = 330 + i * 160; c.h(t, M, y, 300, 52, c.on(c.c.primary, c.bg)); c.p(d, M + 360, y + 6, 1200, 44, c.ink); c.box(M, y + 108, W - 2 * M, 2, c.ink, 0, 0.18, "Filete");
      });
    }),
    P("Concepto", (c) => {
      lesson(c, "El concepto", "02");
      c.h("Una idea por lámina se recuerda mejor.", M, 340, 820, 68, c.ink); c.p("Explícala con un ejemplo cercano y una imagen que ayude a verla.", M, 640, 780, 38, c.ink);
      c.slot(1060, 330, 720, 640, 28);
    }),
    P("Ejercicio", (c) => {
      lesson(c, "Ahora tú", "03");
      three([["Paso 1", "Elige un tema propio."], ["Paso 2", "Haz un boceto rápido."], ["Paso 3", "Compártelo y recibe comentarios."]], ([t, d], x, w, i) => {
        c.box(x, 360, w, 440, "#ffffff", 28, 1, "Tarjeta"); c.dot(x + 48, 420, 100, c.c.primary); c.h(String(i + 1), x + 48, 442, 100, 48, textOn(c.c.primary), "center");
        c.h(t, x + 48, 570, w - 96, 46, "#16141c"); c.p(d, x + 48, 660, w - 96, 32, "#16141c");
      });
      c.p("Tiempo: 20 minutos.", M, 880, 900, 34, c.ink);
    }),
    P("Resumen", (c) => {
      lesson(c, "Para llevar", "04"); c.p("• La idea principal de hoy.\n• Lo que puedes aplicar mañana.\n• Dónde seguir aprendiendo.", M, 360, 1400, 52, c.ink);
    }),
    P("Cierre", (c) => {
      c.fill(c.c.primary); const on = textOn(c.c.primary); c.h("¡Gracias!", M, 380, W - 2 * M, 170, on, "center"); c.p("correo@tumarca.com · @tumarca", M, 640, W - 2 * M, 42, on, "center");
    }),
  ],
};

export const DECK_TEMPLATES: DeckTemplate[] = [propuesta, pitch, portafolio, resultados, lanzamiento, taller];
export const DECK_TEMPLATE_IDS = DECK_TEMPLATES.map((t) => t.id);
export const deckTemplateById = (id: string) => DECK_TEMPLATES.find((t) => t.id === id);

function context(s: Sheet, doc: StudioDocument): Ctx {
  const kit = brandOf(doc); const c = brandRoles(kit);
  const bg = c.light, ink = contrastRatio(c.light, c.dark) >= 4.5 ? c.dark : textOn(c.light);
  const write = (font: string, bold: boolean, lh: number) => (value: string, x: number, y: number, w: number, size: number, color: string, align: "left" | "center" | "right" = "left") =>
    s.text(value, x, y, w, { fontSize: size, bold, color, align, fontFamily: font, lineHeight: lh });
  return {
    s, doc, kit, c, bg, ink,
    h: write(kit.fonts.heading, true, 1.1), p: write(kit.fonts.body, false, 1.45),
    on: (color, over) => (contrastRatio(color, over) >= 3 ? color : textOn(over)),
    fill: (color) => { s.rect(0, 0, W, H, color, { name: "Fondo" }); },
    box: (x, y, w, h, fill, radius = 0, opacity = 1, name = "Forma") => { s.rect(x, y, w, h, fill, { radius, opacity, name }); },
    dot: (x, y, d, fill, opacity = 1) => { s.rect(x, y, d, d, fill, { shape: "ellipse", opacity, name: "Círculo" }); },
    slot: (x, y, w, h, radius = 0) => { s.rect(x, y, w, h, c.secondary, { radius, opacity: 0.18, name: IMAGE_SLOT }); },
    logo: (x, y, w, h, color) => {
      // Sin logotipo se escribe el nombre; uno largo va en dos líneas para que no quede diminuto.
      if (!kit.logos.some((l) => doc.assets[l.assetId]) && kit.name.length > 16) {
        const size = Math.round(h * 0.26);
        s.text(kit.name, x, y + h / 2 - size * 1.2, w, { fontSize: size, bold: true, align: "center", color, fontFamily: kit.fonts.heading, lineHeight: 1.15 });
      } else mark(s, doc, { kit, role: c, bg, ink }, x, y, w, h, color);
    },
  };
}

/** Crea una presentación nueva a partir de una plantilla. Con `id`, repetirlo da lo mismo. */
export function addDeckFromTemplate(doc: StudioDocument, templateId: DeckTemplateId, o: { id?: string; name?: string } = {}): { doc: StudioDocument; deck: Deck } {
  const tpl = deckTemplateById(templateId);
  if (!tpl) throw new Error(`Plantilla de presentación desconocida: ${templateId}`);
  const id = o.id ?? uid("deck");
  if (deckById(doc, id)) return { doc, deck: deckById(doc, id)! };
  let next = addDeck(doc, { id, name: o.name ?? tpl.name }).doc;
  if (!deckById(next, id)) return { doc, deck: { id, name: tpl.name, kind: "presentacion", slides: [] } };
  tpl.pages.forEach((page, i) => {
    let slideId = `${id}-${i + 1}`;
    while (next.artboards.some((a) => a.id === slideId)) slideId += "b";
    next = insertSlide(next, id, slideId, page.name, (s) => page.build(context(s, next)));
  });
  return { doc: next, deck: deckById(next, id)! };
}
