import { addNode, createUiData, newUiNode, updateNode } from "./model";
import { addVariant, instantiate, makeComponent, setInstanceVariant, setOverride } from "./components";
import { addColorStyle, addEffectStyle, addTextStyle, applyStyle, syncBrandStyles } from "./styles";
import { addInteraction, setFlowStart } from "./prototype";
import { addScreen } from "./edit";
import { addPage } from "./model";
import { newGrid } from "./grids";
import type { UiData, UiNode } from "./types";

/** Diseño de ejemplo: app móvil de 3 pantallas con componentes, estilos y prototipo, más una página web. */
export function buildDemoUi(base = "#6d5efc"): UiData {
  let ui = createUiData();
  const page = ui.pages[0].id;
  ui = syncBrandStyles(ui, base, "analogous");
  const brand = Object.values(ui.styles.colors).sort((a, b) => (a.source!.index - b.source!.index));
  const primary = brand[2], accent = brand[4];
  const P = primary.value as string, A = accent.value as string;
  const title = addTextStyle(ui, "Título", { fontFamily: "Inter, system-ui, sans-serif", fontSize: 30, fontWeight: 700, lineHeight: 1.2, letterSpacing: -0.4 }); ui = title.ui;
  const body = addTextStyle(ui, "Cuerpo", { fontFamily: "Inter, system-ui, sans-serif", fontSize: 16, fontWeight: 400, lineHeight: 1.5, letterSpacing: 0 }); ui = body.ui;
  const label = addTextStyle(ui, "Etiqueta", { fontFamily: "Inter, system-ui, sans-serif", fontSize: 15, fontWeight: 600, lineHeight: 1.2, letterSpacing: 0 }); ui = label.ui;
  const soft = addEffectStyle(ui, "Sombra suave", [{ kind: "shadow", x: 0, y: 8, blur: 24, spread: 0, color: "#1a1b2a22" }]); ui = soft.ui;
  const ink = addColorStyle(ui, "Texto / Principal", "#191b24"); ui = ink.ui;
  const muted = addColorStyle(ui, "Texto / Suave", "#6b7185"); ui = muted.ui;

  const add = (type: UiNode["type"], parent: string | null, p: Partial<UiNode>) => { const n = newUiNode(type, p); ui = addNode(ui, n, parent, { pageId: page }); return n.id; };
  const text = (parent: string, t: string, style: string, color: string, p: Partial<UiNode> = {}) => {
    const id = add("text", parent, { name: t.slice(0, 24), text: t, ...p });
    ui = applyStyle(applyStyle(ui, id, "text", style), id, "fill", color); return id;
  };
  const col = (gap = 12, pad = 0, p: Partial<UiNode["layout"] & object> = {}) => ({ dir: "column" as const, gap, padT: pad, padR: pad, padB: pad, padL: pad, primary: "start" as const, counter: "start" as const, ...p });

  // --- Componente: Botón (principal) ---
  const btn = add("frame", null, { name: "Botón", x: -700, y: 0, w: 160, h: 52, sizeW: "hug", sizeH: "hug", radius: 14, fill: null, layout: { dir: "row", gap: 8, padT: 14, padR: 22, padB: 14, padL: 22, primary: "center", counter: "center" } });
  ui = applyStyle(ui, btn, "fill", primary.id);
  const btnText = text(btn, "Botón", label.id, "#ffffff");
  ui = updateNode(ui, btnText, { fill: "#ffffff", styles: { text: label.id } });
  const mk = makeComponent(ui, btn, "Botón")!; ui = mk.ui; const btnComp = mk.id;
  const v = addVariant(ui, btnComp, { Estilo: "Secundario" })!; ui = v.ui;
  const sec = ui.components[v.id].rootId;
  ui = updateNode(ui, sec, { fill: "#ffffff", stroke: primary.value, strokeWidth: 2, styles: {} });
  const secText = ui.nodes[sec].children[0];
  ui = updateNode(ui, secText, { fill: primary.value, styles: { text: label.id } });
  ui = applyStyle(ui, secText, "fill", primary.id);

  // --- Componente: Tarjeta ---
  const card = add("frame", null, { name: "Tarjeta", x: -700, y: 300, w: 345, h: 96, sizeW: "fill", sizeH: "hug", radius: 18, fill: "#ffffff", layout: { dir: "row", gap: 14, padT: 14, padR: 14, padB: 14, padL: 14, primary: "start", counter: "center" } });
  ui = updateNode(ui, card, { effects: [{ kind: "shadow", x: 0, y: 6, blur: 20, spread: 0, color: "#1a1b2a1a" }] });
  const thumb = add("rect", card, { name: "Miniatura", w: 68, h: 68, radius: 14 }); ui = applyStyle(ui, thumb, "fill", accent.id);
  const info = add("frame", card, { name: "Info", sizeW: "fill", sizeH: "hug", fill: null, layout: col(4) });
  const cTitle = text(info, "Título de la tarjeta", label.id, ink.id, { sizeW: "fill" });
  const cSub = text(info, "Descripción breve de la tarjeta", body.id, muted.id, { sizeW: "fill", fontSize: 14 });
  ui = updateNode(ui, cSub, { fontSize: 14, styles: { fill: muted.id } });
  const mc = makeComponent(ui, card, "Tarjeta")!; ui = mc.ui; const cardComp = mc.id;

  // --- Pantalla 1: Bienvenida ---
  const s1 = addScreen(ui, page, { deviceId: "iphone-18-pro", name: "Bienvenida", x: 0, y: 0 }); ui = s1.ui;
  ui = updateNode(ui, s1.id, { fill: "#f6f7fb", layout: col(20, 28, { primary: "center", counter: "center" }) });
  const hero = add("rect", s1.id, { name: "Ilustración", w: 280, h: 280, radius: 140, fill: { type: "linear", angle: 45, stops: [{ offset: 0, color: P }, { offset: 1, color: A }] } });
  ui = updateNode(ui, hero, { effects: [{ kind: "shadow", x: 0, y: 18, blur: 40, spread: 0, color: "#6d5efc55" }] });
  const hd = text(s1.id, "Diseña sin fricción", title.id, ink.id, { sizeW: "fill", textAlign: "center" });
  ui = updateNode(ui, hd, { textAlign: "center" });
  const sub = text(s1.id, "Crea apps y sitios web con auto layout, componentes y prototipos listos para probar.", body.id, muted.id, { sizeW: "fill", textAlign: "center" });
  ui = updateNode(ui, sub, { textAlign: "center" });
  const b1 = instantiate(ui, btnComp, s1.id, {})!; ui = b1.ui; ui = updateNode(ui, b1.id, { sizeW: "fill", name: "Comenzar" });
  ui = setOverride(ui, b1.id, btnText, { text: "Comenzar" });
  const b2 = instantiate(ui, btnComp, s1.id, {})!; ui = b2.ui;
  ui = setOverride(ui, b2.id, btnText, { text: "Ya tengo una cuenta" });
  ui = updateNode(ui, b2.id, { sizeW: "fill", name: "Ya tengo cuenta" });
  ui = setInstanceVariant(ui, b2.id, { Estilo: "Secundario" });

  // --- Pantalla 2: Inicio ---
  const s2 = addScreen(ui, page, { deviceId: "iphone-18-pro", name: "Inicio" }); ui = s2.ui;
  ui = updateNode(ui, s2.id, { fill: "#f6f7fb", layout: col(18, 20, { padT: 64 } as never) });
  ui = updateNode(ui, s2.id, { layout: { ...ui.nodes[s2.id].layout!, padT: 64 } });
  const head = add("frame", s2.id, { name: "Encabezado", sizeW: "fill", sizeH: "hug", fill: null, layout: { dir: "row", gap: 12, padT: 0, padR: 0, padB: 0, padL: 0, primary: "between", counter: "center" } });
  const hText = add("frame", head, { name: "Saludo", sizeW: "hug", sizeH: "hug", fill: null, layout: col(2) });
  text(hText, "Hola, Dani", body.id, muted.id);
  text(hText, "Tus proyectos", title.id, ink.id);
  const avatar = add("ellipse", head, { name: "Avatar", w: 48, h: 48 }); ui = applyStyle(ui, avatar, "fill", accent.id);
  const search = add("frame", s2.id, { name: "Buscador", sizeW: "fill", h: 48, radius: 14, fill: "#ffffff", stroke: "#e3e6ee", strokeWidth: 1, layout: { dir: "row", gap: 8, padT: 0, padR: 16, padB: 0, padL: 16, primary: "start", counter: "center" } });
  text(search, "Buscar diseños…", body.id, muted.id);
  const items: [string, string][] = [["Rediseño de app bancaria", "12 pantallas · hace 2 h"], ["Landing de producto", "5 pantallas · ayer"], ["Sistema de diseño", "48 componentes · lun"]];
  const cards: string[] = [];
  items.forEach(([t, d]) => {
    const c = instantiate(ui, cardComp, s2.id, {})!; ui = c.ui; ui = updateNode(ui, c.id, { sizeW: "fill", name: t });
    ui = setOverride(ui, c.id, cTitle, { text: t }); ui = setOverride(ui, c.id, cSub, { text: d }); cards.push(c.id);
  });
  const nav = add("frame", s2.id, { name: "Barra inferior", sizeW: "fill", h: 64, radius: 22, fill: "#ffffff", layout: { dir: "row", gap: 0, padT: 0, padR: 24, padB: 0, padL: 24, primary: "between", counter: "center" } });
  ui = updateNode(ui, nav, { effects: [{ kind: "shadow", x: 0, y: 6, blur: 20, spread: 0, color: "#1a1b2a1a" }] });
  ["Inicio", "Explorar", "Perfil"].forEach((t, i) => { const tt = text(nav, t, label.id, i === 0 ? primary.id : muted.id); void tt; });
  // la barra queda al fondo con un espaciador flexible
  const spacer = add("frame", s2.id, { name: "Espaciador", sizeW: "fill", sizeH: "fill", fill: null });
  { const kids = ui.nodes[s2.id].children.filter((c) => c !== spacer && c !== nav); ui = updateNode(ui, s2.id, { children: [...kids, spacer, nav] }); }

  // --- Pantalla 3: Detalle ---
  const s3 = addScreen(ui, page, { deviceId: "iphone-18-pro", name: "Detalle" }); ui = s3.ui;
  ui = updateNode(ui, s3.id, { fill: "#ffffff", layout: col(16, 0) });
  const cover = add("rect", s3.id, { name: "Portada", sizeW: "fill", h: 300, fill: { type: "linear", angle: 135, stops: [{ offset: 0, color: A }, { offset: 1, color: P }] } });
  void cover;
  const dBody = add("frame", s3.id, { name: "Contenido", sizeW: "fill", sizeH: "fill", fill: null, layout: col(12, 24, { primary: "start" }) });
  text(dBody, "Rediseño de app bancaria", title.id, ink.id, { sizeW: "fill" });
  text(dBody, "Flujos de onboarding, tarjetas y transferencias con un sistema de componentes compartido.", body.id, muted.id, { sizeW: "fill" });
  const back = instantiate(ui, btnComp, dBody, {})!; ui = back.ui; ui = updateNode(ui, back.id, { sizeW: "fill", name: "Volver" });
  ui = setOverride(ui, back.id, btnText, { text: "Volver al inicio" }); ui = setInstanceVariant(ui, back.id, { Estilo: "Secundario" });

  // --- Prototipo ---
  ui = setFlowStart(ui, s1.id);
  ui = addInteraction(ui, b1.id, { action: "navigate", target: s2.id, transition: { type: "slide-left", duration: 320, easing: "ease-out" } }).ui;
  ui = addInteraction(ui, b2.id, { action: "navigate", target: s2.id, transition: { type: "dissolve", duration: 250, easing: "ease" } }).ui;
  ui = addInteraction(ui, cards[0], { action: "navigate", target: s3.id, transition: { type: "slide-left", duration: 300, easing: "ease-out" } }).ui;
  ui = addInteraction(ui, back.id, { action: "back", transition: { type: "slide-right", duration: 300, easing: "ease-out" } }).ui;

  // --- Página web ---
  const pg = addPage(ui, "Sitio web"); ui = pg.ui;
  const web = addScreen(ui, pg.id, { deviceId: "desktop", name: "Landing", x: 0, y: 0 }); ui = web.ui;
  ui = updateNode(ui, web.id, { fill: "#ffffff", layout: col(0, 0), grids: [newGrid("columns", { count: 12, gutter: 24, margin: 80 })] });
  const addW = (type: UiNode["type"], parent: string, p: Partial<UiNode>) => { const n = newUiNode(type, p); ui = addNode(ui, n, parent, { pageId: pg.id }); return n.id; };
  const navb = addW("frame", web.id, { name: "Navegación", sizeW: "fill", h: 72, fill: "#ffffff", layout: { dir: "row", gap: 32, padT: 0, padR: 80, padB: 0, padL: 80, primary: "between", counter: "center" } });
  const logo = addW("text", navb, { name: "Logo", text: "estudio", fontSize: 22, fontWeight: 800, fill: primary.value, sizeW: "hug", sizeH: "hug" }); ui = applyStyle(ui, logo, "fill", primary.id);
  const links = addW("frame", navb, { name: "Enlaces", sizeW: "hug", sizeH: "hug", fill: null, layout: { dir: "row", gap: 28, padT: 0, padR: 0, padB: 0, padL: 0, primary: "start", counter: "center" } });
  ["Producto", "Precios", "Recursos"].forEach((t) => addW("text", links, { name: t, text: t, fontSize: 15, fontWeight: 500, fill: "#444a5c", sizeW: "hug", sizeH: "hug" }));
  const heroW = addW("frame", web.id, { name: "Hero", sizeW: "fill", sizeH: "hug", fill: "#f6f7fb", layout: { dir: "column", gap: 20, padT: 96, padR: 80, padB: 96, padL: 80, primary: "start", counter: "center" } });
  addW("text", heroW, { name: "Titular", text: "Todo tu estudio creativo\nen un solo lugar", fontSize: 56, fontWeight: 800, lineHeight: 1.1, letterSpacing: -1, textAlign: "center", fill: "#191b24", sizeW: "fill", sizeH: "hug" });
  addW("text", heroW, { name: "Bajada", text: "Foto, vector, video y diseño de interfaces con el mismo proyecto.", fontSize: 20, fill: "#6b7185", textAlign: "center", sizeW: "fill", sizeH: "hug" });
  const cta = instantiate(ui, btnComp, heroW, {})!; ui = cta.ui; ui = setOverride(ui, cta.id, btnText, { text: "Probar gratis" });
  return ui;
}
