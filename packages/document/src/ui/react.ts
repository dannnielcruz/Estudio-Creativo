// Exportar UI/Web a un proyecto de React (Vite + TypeScript), ADR 0135.
// Reutiliza el CSS de la exportación HTML (`cssDecls`) y ajusta lo que el lienzo dibuja distinto que el navegador.
import { APP_INTER } from "../interfont";
import { paintDef } from "../paintsvg";
import { fmt } from "../path";
import type { Paint, TextRunStyle } from "../types";
import { paragraphStyle, sliceRuns } from "../textruns";
import { PARAGRAPH_FORMAT_KEYS } from "../typography";
import { cssDecls, cssText, type CssDecl } from "./css";
import { layoutRoot, approxMeasurer, type LNode, type Measurer } from "./layout";
import { colorIn } from "./modes";
import { nodeInteractions } from "./states";
import { baseScreens, variantsOf } from "./html";
import { runProps, uiStyled } from "./textruns";
import { shapePoints } from "./shape";
import type { Interaction, UiComponent, UiData, UiNode } from "./types";

export interface ReactFontFile { bytes: Uint8Array; bold: boolean; italic: boolean }
export interface ReactOptions {
  measurer?: Measurer;
  /** `src` (data URL) de una imagen por id de asset. */
  asset?(id: string): string | undefined;
  /** Archivos de una tipografía que no sea la de la app, si se pueden incluir. */
  font?(family: string): ReactFontFile[] | undefined;
  name?: string;
}
export interface ReactProject { files: { path: string; data: Uint8Array | string }[]; warnings: string[]; screens: { name: string; route: string; id: string }[] }

// ---------- nombres ----------

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const slug = (s: string) => plain(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "capa";
const words = (s: string) => plain(s).split(/[^A-Za-z0-9]+/).filter(Boolean);
const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);
const pascal = (s: string, fallback: string) => { const n = words(s).map(cap).join("").slice(0, 48); return !n ? fallback : /^[0-9]/.test(n) ? fallback + n : n; };
const camel = (s: string, fallback: string) => { const p = pascal(s, cap(fallback)); return p.charAt(0).toLowerCase() + p.slice(1); };
/** Nombres que chocarían con JavaScript, React o las propiedades de un elemento. */
const RESERVED = new Set(["App", "React", "Object", "String", "Number", "Boolean", "Array", "Image", "Map", "Set", "Date", "Error", "Function", "Symbol", "Math", "JSON", "Promise", "Text", "Node", "Element", "Fragment", "Screen"]);
const RESERVED_PROPS = new Set(["className", "key", "ref", "children", "style", "interacciones", "estatico", "onClick", "onMouseEnter", "onMouseLeave", "onPointerDown", "onPointerUp", "title", "id", "role", "default", "new", "class", "for", "if", "in", "do", "var", "let", "const", "this", "return", "switch", "case", "function", "void", "with", "delete", "true", "false", "null", "import", "export", "extends", "super", "try", "catch", "throw", "typeof", "yield", "static", "enum", "await"]);
function unique(name: string, taken: Set<string>, sep = ""): string {
  let out = name, i = 2;
  while (taken.has(out)) out = `${name}${sep}${i++}`;
  taken.add(out);
  return out;
}
const q = (s: string) => JSON.stringify(s).replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
const attr = (name: string, value: string) => (/["\\\n\r&<>{}\u2028\u2029]/.test(value) ? `${name}={${q(value)}}` : `${name}="${value}"`);
const comment = (s: string) => s.replace(/\*\//g, "* /").replace(/[\r\n]+/g, " ");

// ---------- CSS ----------

const safeValue = (v: string) => (v.startsWith('url("data:') || v.startsWith('drop-shadow') ? v : v.replace(/[;{}<>\\]/g, ""));
const rule = (selector: string, decls: CssDecl[]) => (decls.length ? `${selector} {\n${cssText(decls.map(([k, v]) => [k, safeValue(v)] as CssDecl), "  ")}\n}` : "");
const px = (n: number) => `${fmt(Math.round(n * 100) / 100)}px`;

/** Lo que cambia de `from` a `to`; lo que desaparece vuelve a su valor inicial. */
function diffDecls(from: CssDecl[], to: CssDecl[]): CssDecl[] {
  const a = new Map(from), b = new Map(to); const out: CssDecl[] = [];
  for (const [k, v] of b) if (a.get(k) !== v) out.push([k, v]);
  for (const k of a.keys()) if (!b.has(k)) out.push([k, "unset"]);
  return out;
}

const svgUrl = (w: number, h: number, body: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(w)}" height="${fmt(h)}" viewBox="0 0 ${fmt(w)} ${fmt(h)}" preserveAspectRatio="none">${body}</svg>`).replace(/'/g, "%27")}")`;

function svgPaint(p: Paint | null, w: number, h: number): { defs: string; fill: string } {
  if (!p) return { defs: "", fill: "none" };
  const def = paintDef(p, { x: 0, y: 0, width: w, height: h }, "p");
  if (def) return { defs: def, fill: "url(#p)" };
  return { defs: "", fill: typeof p === "string" ? p.replace(/[<>"&]/g, "") : "none" };
}

interface Tokens { colors: Map<string, string> }
/** Las formas de color liso van como SVG; con degradado o motivo, como imagen de fondo. */
const inlineShape = (n: UiNode) => n.type === "rect" && !!n.shape && (n.fill === null || typeof n.fill === "string");
const polygon = (n: UiNode, w: number, h: number) => shapePoints(n.shape!, w, h).map(([x, y]) => `${fmt(x)},${fmt(y)}`).join(" ");

/** CSS de un nodo tal como se ve en el lienzo de la app. */
function nodeDecls(ui: UiData, l: LNode, parent: LNode | null, tk: Tokens, warn: (m: string) => void): CssDecl[] {
  const n = l.node;
  let d = cssDecls(l, parent);
  const drop = (...keys: string[]) => { d = d.filter(([k]) => !keys.includes(k)); };
  const set = (k: string, v: string) => { const i = d.findIndex(([x]) => x === k); if (i >= 0) d[i] = [k, v]; else d.push([k, v]); };
  const w = Math.max(1, l.w), h = Math.max(1, l.h);
  const isShape = n.type === "rect" && !!n.shape;

  // Posición libre: las restricciones se traducen para que se adapte igual que en la app.
  if (parent && !parent.node.layout) {
    const pw = parent.w, ph = parent.h;
    const c = n.constraints;
    const axis = (mode: string, pos: number, size: number, total: number, start: "left" | "top", end: "right" | "bottom", dim: "width" | "height", fill: boolean) => {
      if (fill) return;
      const pct = (v: number) => `${fmt(Math.round((v / Math.max(1, total)) * 1e4) / 100)}%`;
      if (mode === end) { drop(start); set(end, px(total - pos - size)); }
      else if (mode === "leftright" || mode === "topbottom") { set(start, px(pos)); set(end, px(total - pos - size)); drop(dim); }
      else if (mode === "center") set(start, `calc(50% + ${px(pos - total / 2)})`);
      else if (mode === "scale") { set(start, pct(pos)); set(dim, pct(size)); }
    };
    axis(c.h, l.x, l.w, pw, "left", "right", "width", n.sizeW === "fill");
    axis(c.v, l.y, l.h, ph, "top", "bottom", "height", n.sizeH === "fill");
  }

  if (n.type === "text") {
    set("white-space", n.sizeW === "hug" ? "pre" : "pre-wrap");
    if (typeof n.fill !== "string") set("color", "#000000"); // así lo dibuja el lienzo
  } else if (isShape) {
    drop("clip-path", "border", "background", "background-color", "border-radius");
    const stroked = !!n.stroke && n.strokeWidth > 0 && typeof n.stroke === "string";
    if (inlineShape(n)) {
      // el polígono va como SVG dentro de la capa y toma estos colores
      set("fill", (n.fill as string | null) ?? "none");
      if (stroked) { set("stroke", n.stroke as string); set("stroke-width", px(n.strokeWidth)); }
    } else {
      const p = svgPaint(n.fill, w, h);
      const stroke = stroked ? ` stroke="${(n.stroke as string).replace(/[<>"&]/g, "")}" stroke-width="${fmt(n.strokeWidth)}"` : "";
      set("background-image", svgUrl(w, h, `${p.defs ? `<defs>${p.defs}</defs>` : ""}<polygon points="${polygon(n, w, h)}" fill="${p.fill}"${stroke}/>`));
      set("background-size", "100% 100%");
    }
  } else if (n.fill && typeof n.fill !== "string" && (n.fill.type === "pattern" || n.fill.type === "mesh")) {
    drop("background", "background-color");
    const p = svgPaint(n.fill, w, h);
    set("background-image", svgUrl(w, h, `<defs>${p.defs}</defs><rect width="${fmt(w)}" height="${fmt(h)}" fill="${p.fill}"/>`));
    set("background-size", "100% 100%");
  }

  // El lienzo centra el trazo en el borde y no le quita espacio al contenido.
  drop("border");
  const leaf = l.children.length === 0;
  const shadows: string[] = [];
  if (!isShape && n.type !== "text" && n.stroke && n.strokeWidth > 0) {
    if (typeof n.stroke !== "string") warn(`Trazo con degradado o motivo en «${n.name}»: no se incluyó.`);
    else if (leaf) { set("outline", `${px(n.strokeWidth)} solid ${n.stroke}`); set("outline-offset", px(-n.strokeWidth / 2)); }
    else shadows.push(`0 0 0 ${px(n.strokeWidth / 2)} ${n.stroke}`, `inset 0 0 0 ${px(n.strokeWidth / 2)} ${n.stroke}`);
  }

  // Sombras: el lienzo las calcula sobre todo lo dibujado; sin relleno propio se usa drop-shadow.
  drop("box-shadow");
  const fx = n.effects.filter((e) => e.kind === "shadow");
  const asFilter = n.type === "text" || isShape || (!n.fill && n.type !== "image");
  const filters: string[] = [];
  for (const e of fx) {
    if (e.kind !== "shadow") continue;
    if (e.inner) { warn(`Sombra interior en «${n.name}»: el lienzo de la app no la dibuja, el código sí la incluye.`); shadows.push(`inset ${px(e.x)} ${px(e.y)} ${px(e.blur)} ${px(e.spread)} ${e.color}`); }
    else if (asFilter) filters.push(`drop-shadow(${px(e.x)} ${px(e.y)} ${px(e.blur / 2)} ${safeValue(e.color)})`);
    else shadows.push(`${px(e.x)} ${px(e.y)} ${px(e.blur)} ${px(e.spread)} ${e.color}`);
  }
  if (shadows.length) set("box-shadow", shadows.join(", "));
  const blur = d.find(([k]) => k === "filter")?.[1];
  if (filters.length) set("filter", [blur ? safeValue(blur) : "", ...filters].filter(Boolean).join(" "));

  if (n.type === "image") {
    if (!n.fill) set("background-color", n.assetId ? "transparent" : "#e3e6ee");
    set("max-width", "none");
  }

  // Estilos de color compartidos: variables, para que los modos sigan funcionando.
  const variable = (styleId: string | undefined) => (styleId ? tk.colors.get(styleId) : undefined);
  const fillVar = variable(n.styles.fill), strokeVar = variable(n.styles.stroke);
  const swap = (value: Paint | null, name: string | undefined) => {
    if (!name || typeof value !== "string") return;
    d = d.map(([k, v]) => [k, v.split(value).join(`var(--${name})`)] as CssDecl);
  };
  swap(n.fill, fillVar); if (n.stroke !== n.fill) swap(n.stroke, strokeVar);
  return d;
}

// ---------- árbol de elementos ----------

interface Element { sel: string; decls: CssDecl[] }
/** Un miembro de una familia de componentes (una variante), ya compuesto. */
interface Member {
  comp: UiComponent;
  cls: string;
  l: LNode;
  /** Elementos dibujados, por ruta de nodos desde la raíz. */
  elements: Map<string, Element>;
  jsx: string;
  css: string[];
  /** Nombre de la propiedad de texto, visibilidad, imagen o ranura, por ruta. */
  text: Map<string, string>; show: Map<string, string>; image: Map<string, string>; slot: Map<string, string>;
  interactions: Interaction[];
}
interface Family {
  key: string; name: string; base: string; members: Member[];
  variantProps: Record<string, string[]>;
  variantNames: Map<string, string>;
  props: Map<string, { type: "string" | "boolean" | "ReactNode" }>;
  imports: Set<string>;
}

const relOf = (rid: string, rootRid: string) => (rid === rootRid ? "" : rid.startsWith(rootRid + "/") ? rid.slice(rootRid.length + 1) : rid);
const familyKey = (c: UiComponent) => c.setId ?? c.id;
const walkL = (l: LNode, fn: (l: LNode) => void) => { fn(l); l.children.forEach((c) => walkL(c, fn)); };
/** Nodos de un componente con su ruta relativa, sin entrar en instancias. */
function componentNodes(l: LNode): { rel: string; l: LNode }[] {
  const out: { rel: string; l: LNode }[] = [];
  const walk = (x: LNode) => { for (const c of x.children) { out.push({ rel: relOf(c.id, l.id), l: c }); if (!c.node.instanceOf) walk(c); } };
  walk(l);
  return out;
}

export function reactProject(ui: UiData, o: ReactOptions = {}): ReactProject {
  const m = o.measurer ?? approxMeasurer;
  const warnings: string[] = [];
  const warned = new Set<string>();
  const warn = (msg: string) => { if (!warned.has(msg)) { warned.add(msg); warnings.push(msg); } };

  // ----- variables de color -----
  const tk: Tokens = { colors: new Map() };
  const varNames = new Set<string>();
  for (const c of Object.values(ui.styles.colors)) if (typeof c.value === "string") tk.colors.set(c.id, unique(slug(c.name), varNames, "-"));
  const modeSlug = new Map<string, string>(); { const t = new Set<string>(); for (const md of ui.styles.modes) modeSlug.set(md.id, unique(slug(md.name), t, "-")); }

  const pages = baseScreens(ui).filter((s) => !s.componentId);
  const takenNames = new Set<string>(RESERVED);

  // ----- familias de componentes -----
  const comps = Object.values(ui.components).filter((c) => ui.nodes[c.rootId]);
  const families = new Map<string, Family>();
  for (const c of comps) {
    const key = familyKey(c);
    let f = families.get(key);
    if (!f) {
      const setName = c.setId ? ui.componentSets[c.setId]?.name : undefined;
      const name = unique(pascal(setName ?? c.name, "Componente"), takenNames);
      f = { key, name, base: unique(slug(setName ?? c.name), new Set(), "-"), members: [], variantProps: c.setId ? ui.componentSets[c.setId]?.props ?? {} : {}, variantNames: new Map(), props: new Map(), imports: new Set() };
      families.set(key, f);
    }
  }
  const baseTaken = new Set<string>(); for (const f of families.values()) f.base = unique(f.base, baseTaken, "-");
  for (const f of families.values()) { const t = new Set(RESERVED_PROPS); for (const k of Object.keys(f.variantProps)) f.variantNames.set(k, unique(camel(k, "variante"), t)); }

  // Primera pasada: qué capas ocultas llega a mostrar alguna instancia.
  const shown = new Set<string>();
  for (const c of comps) for (const p of c.props ?? []) if (p.kind === "bool") shown.add(p.target);
  const allRoots = [...pages.flatMap((s) => [s, ...variantsOf(ui, s.id)]).map((s) => s.id), ...comps.map((c) => c.rootId)];
  for (const id of allRoots) {
    const l = layoutRoot(ui, id, m); if (!l) continue;
    walkL(l, (x) => { if (x.node.instanceOf) walkL(x, (y) => { const src = y.rn.src; if (ui.nodes[src] && !ui.nodes[src].visible) shown.add(src); }); });
  }
  const openUi: UiData = shown.size ? { ...ui, nodes: Object.fromEntries(Object.entries(ui.nodes).map(([k, n]) => [k, shown.has(k) && !n.visible ? { ...n, visible: true } : n])) } : ui;

  // Variantes compuestas, sin JSX todavía.
  const byComp = new Map<string, { fam: Family; mem: Member }>();
  for (const c of comps) {
    const fam = families.get(familyKey(c))!;
    const l = layoutRoot(openUi, c.rootId, m); if (!l) continue;
    const label = c.variant ? Object.values(c.variant).join("-") : "";
    const cls = c.setId ? unique(`${fam.base}--${slug(label || "base")}`, new Set(fam.members.map((x) => x.cls)), "-") : fam.base;
    const mem: Member = { comp: c, cls, l, elements: new Map(), jsx: "", css: [], text: new Map(), show: new Map(), image: new Map(), slot: new Map(), interactions: l.node.interactions.filter((i) => i.action === "variant") };
    fam.members.push(mem); byComp.set(c.id, { fam, mem });
  }

  // ----- propiedades que necesita cada familia -----
  const propName = (fam: Family, wanted: string, type: "string" | "boolean" | "ReactNode") => {
    const taken = new Set([...RESERVED_PROPS, ...fam.variantNames.values()]);
    let name = camel(wanted, "capa"), i = 2;
    while (taken.has(name) || (fam.props.has(name) && fam.props.get(name)!.type !== type)) name = `${camel(wanted, "capa")}${type === "boolean" && i === 2 ? "Visible" : i}`, i++;
    fam.props.set(name, { type });
    return name;
  };
  /** Registra la propiedad `kind` del elemento `rel` en la variante, con el nombre de la propiedad del componente si la hay. */
  const need = (fam: Family, mem: Member, kind: "text" | "show" | "image" | "slot", rel: string, node: UiNode, label?: string) => {
    const map = mem[kind];
    if (map.has(rel)) return;
    const own = mem.comp.props?.find((p) => p.target === node.id && ({ text: "text", show: "bool", slot: "swap", image: "" } as const)[kind] === p.kind);
    const inner = componentNodes(mem.l).filter((x) => x.l.node.name === node.name && x.l.node.type === node.type);
    const nth = inner.findIndex((x) => x.rel === rel);
    const self = kind === "text" && slug(node.name) === fam.base ? "texto" : undefined;
    const wanted = own?.name ?? label ?? self ?? `${kind === "show" ? "mostrar " : kind === "image" ? "imagen " : ""}${node.name}${nth > 0 ? ` ${nth + 1}` : ""}`;
    map.set(rel, propName(fam, wanted, kind === "show" ? "boolean" : kind === "slot" ? "ReactNode" : "string"));
  };
  for (const { fam, mem } of byComp.values()) {
    for (const p of mem.comp.props ?? []) {
      const hit = componentNodes(mem.l).find((x) => x.l.rn.src === p.target);
      if (!hit) continue;
      need(fam, mem, p.kind === "text" ? "text" : p.kind === "bool" ? "show" : "slot", hit.rel, ui.nodes[p.target], p.name);
    }
    // Capas ocultas que alguien muestra: siempre son una propiedad.
    for (const { rel, l } of componentNodes(mem.l)) if (ui.nodes[l.rn.src] && !ui.nodes[l.rn.src].visible) need(fam, mem, "show", rel, ui.nodes[l.rn.src]);
  }
  /** ¿Una instancia anidada usa otro componente o cambia algo por dentro? Entonces se pasa entera como ranura. */
  const differs = (a: LNode, b: LNode) => {
    if (a.node.instanceOf !== b.node.instanceOf) return true;
    const inside = (root: LNode) => {
      const out: unknown[] = [];
      const walk = (x: LNode) => { for (const c of x.children) { out.push([relOf(c.id, root.id), c.node.text, c.node.assetId, c.node.instanceOf, nodeDecls(ui, c, x, tk, () => {})]); walk(c); } };
      walk(root);
      return JSON.stringify(out);
    };
    return inside(a) !== inside(b);
  };
  /** Compara una instancia compuesta con su variante y registra las propiedades que hacen falta. */
  const scan = (inst: LNode) => {
    const hit = byComp.get(inst.node.instanceOf!); if (!hit) return;
    const { fam, mem } = hit;
    const present = new Map<string, LNode>();
    const collect = (x: LNode) => { for (const c of x.children) { present.set(relOf(c.id, inst.id), c); if (!c.node.instanceOf) collect(c); } };
    collect(inst);
    for (const { rel, l } of componentNodes(mem.l)) {
      const other = present.get(rel);
      const parentRel = rel.includes("/") ? rel.slice(0, rel.lastIndexOf("/")) : "";
      if (!other) { if (!parentRel || present.has(parentRel)) need(fam, mem, "show", rel, l.node); continue; }
      if (l.node.type === "text" && other.node.text !== l.node.text) need(fam, mem, "text", rel, l.node);
      if (l.node.type === "image" && other.node.assetId !== l.node.assetId) need(fam, mem, "image", rel, l.node);
      if (l.node.instanceOf && differs(l, other)) need(fam, mem, "slot", rel, l.node);
    }
  };
  for (const id of allRoots) {
    const l = layoutRoot(ui, id, m); if (!l) continue;
    walkL(l, (x) => { if (x.node.instanceOf) scan(x); });
  }

  // ----- imágenes -----
  const images = new Map<string, { file: string; name: string; data: Uint8Array }>();
  const imageTaken = new Set<string>();
  const image = (assetId: string | null, label: string): string | null => {
    if (!assetId) return null;
    const known = images.get(assetId); if (known) return known.name;
    const src = o.asset?.(assetId);
    const hit = src && /^data:image\/([a-z0-9.+-]+)(;base64)?,(.*)$/is.exec(src);
    if (!hit) { warn(`No se pudo incluir la imagen de «${label}».`); return null; }
    const ext = hit[1] === "svg+xml" ? "svg" : hit[1] === "jpeg" ? "jpg" : hit[1].replace(/[^a-z0-9]/gi, "");
    const data = hit[2] ? Uint8Array.from(atob(hit[3]), (ch) => ch.charCodeAt(0)) : new TextEncoder().encode(decodeURIComponent(hit[3]));
    const base = unique(slug(label), imageTaken, "-");
    const name = unique(camel(`img ${base}`, "img"), takenNames);
    images.set(assetId, { file: `${base}.${ext}`, name, data });
    return name;
  };

  // ----- tipografías -----
  const families_ = new Set<string>();
  const addFamily = (css: string) => { families_.add(css); };
  const textStyleClass = new Map<string, string>(); { const t = new Set<string>(); for (const s of Object.values(ui.styles.texts)) textStyleClass.set(s.id, unique(`texto-${slug(s.name)}`, t, "-")); }

  // ----- rutas de pantallas -----
  const routes = new Set<string>(); const screenNames = new Map<string, { name: string; route: string; cls: string }>();
  const start = pages.find((s) => s.flowStart) ?? pages[0];
  const screenClasses = new Set<string>(baseTaken);
  for (const s of pages) screenNames.set(s.id, { name: unique(pascal(s.name, "Pantalla"), takenNames), route: unique(slug(s.name), routes, "-"), cls: unique(slug(s.name), screenClasses, "-") });
  const routeOf = (id: string | null) => { const n = id ? ui.nodes[id] : undefined; if (!n) return null; return screenNames.get(n.responsive?.of ?? n.id)?.route ?? null; };

  // ----- JSX -----
  interface Scope {
    cls: string;
    imports: Set<string>;
    assets: Set<string>;
    /** Selector que antecede a las reglas de esta unidad. */
    under: string;
    taken: Set<string>;
    css: string[];
    elements: Map<string, Element>;
    member?: { fam: Family; mem: Member };
    screen?: boolean;
    usesNav: boolean;
    timers: string[];
  }

  const imageImports = (name: string, scope: Scope) => { scope.assets.add(name); return name; };

  /** Atributos de las interacciones de navegación de un nodo. */
  const navAttrs = (list: Interaction[], name: string, scope: Scope): string => {
    const out: string[] = [];
    const target = (i: Interaction) => {
      if (i.action === "back") return { route: null };
      const route = routeOf(i.target); if (!route) { warn(`«${name}» navega a una pantalla que no existe.`); return null; }
      if (i.transition.type === "smart") warn("La animación inteligente entre pantallas se exportó como fundido.");
      const t = i.transition.type === "smart" ? "dissolve" : i.transition.type;
      return { route: `${q(route)}, { tipo: ${q(t)}, ms: ${Math.round(i.transition.duration)}, curva: ${q(i.transition.easing)} }` };
    };
    for (const trigger of ["click", "hover", "press", "after"] as const) {
      const i = list.find((x) => x.trigger === trigger && x.action !== "variant"); if (!i) continue;
      const to = target(i); if (!to) continue;
      scope.usesNav = true;
      const code = to.route === null ? "nav.atras()" : `nav.ir(${to.route})`;
      if (trigger === "after") scope.timers.push(`setTimeout(() => ${code}, ${Math.max(0, Math.round(i.delay))})`);
      else if (trigger === "click") out.push(`{...nav.enlace(() => ${code})}`);
      else out.push(`${trigger === "hover" ? "onPointerEnter" : "onPointerDown"}={() => ${code}}`);
    }
    return out.length ? " " + out.join(" ") : "";
  };

  const modeAttr = (n: UiNode) => (n.mode && modeSlug.has(n.mode) ? ` data-modo=${q(modeSlug.get(n.mode)!)}` : "");

  const runStyle = (props: [string, string][]) => `{ ${props.map(([k, v]) => `${/^-/.test(k) ? q(k) : k.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())}: ${q(v)}`).join(", ")} }`;
  const inlineRuns = (n: UiNode, runs: TextRunStyle[] & { start?: number; end?: number }[], text: string) => {
    let out = "", at = 0;
    for (const r of [...(runs as unknown as NonNullable<UiNode["runs"]>)].sort((a, b) => a.start - b.start)) {
      const from = Math.max(at, r.start), to = Math.min(text.length, r.end);
      if (to <= from) continue;
      const props = runProps(n, r);
      if (r.fontFamily) addFamily(r.fontFamily);
      if (from > at) out += `{${q(text.slice(at, from))}}`;
      out += props.length ? `<span style={${runStyle(props)}}>{${q(text.slice(from, to))}}</span>` : `{${q(text.slice(from, to))}}`;
      at = to;
    }
    if (at < text.length) out += `{${q(text.slice(at))}}`;
    return out;
  };
  /** Contenido de un texto con estilos por tramo. */
  const richText = (n: UiNode): string => {
    const text = n.text ?? "";
    const runs = (n.runs ?? []) as never;
    if (!n.runs?.some((r) => PARAGRAPH_FORMAT_KEYS.some((k) => r[k] !== undefined))) return inlineRuns(n, runs, text);
    const styled = uiStyled(n); let at = 0;
    return text.split("\n").map((raw) => {
      const from = at; at = from + raw.length + 1;
      const f = paragraphStyle(styled, from, from);
      const style: [string, string][] = [["display", "block"], ["text-align", f.justify && f.justify !== "none" ? "justify" : f.align ?? "left"], ["text-indent", px(f.indentFirst ?? 0)], ["padding", `0 ${px(f.indentRight ?? 0)} 0 ${px(f.indentLeft ?? 0)}`], ["margin", `${px(f.spaceBefore ?? 0)} 0 ${px(f.spaceAfter ?? 0)}`]];
      return `<span style={${runStyle(style)}}>${inlineRuns(n, sliceRuns(n.runs, from, from + raw.length) as never, raw) || "<br />"}</span>`;
    }).join("");
  };

  /** Clase de estilo de texto compartido, quitando de la regla lo que ya pone la clase. */
  const withTextStyle = (n: UiNode, decls: CssDecl[]): { extra: string; decls: CssDecl[] } => {
    const s = n.type === "text" && n.styles.text ? ui.styles.texts[n.styles.text] : undefined;
    const cls = s && textStyleClass.get(s.id); if (!cls || !s) return { extra: "", decls };
    const same = new Map(textStyleDecls(s));
    return { extra: ` ${cls}`, decls: decls.filter(([k, v]) => same.get(k) !== v) };
  };
  const textStyleDecls = (s: { fontFamily: string; fontSize: number; fontWeight: number; lineHeight: number; letterSpacing: number }): CssDecl[] => [
    ["font-family", s.fontFamily], ["font-size", px(s.fontSize)], ["font-weight", String(s.fontWeight)], ["line-height", fmt(Math.round(s.lineHeight * 100) / 100)],
    ...(s.letterSpacing ? [["letter-spacing", px(s.letterSpacing)] as CssDecl] : []),
  ];

  const elementClass = (scope: Scope, n: UiNode) => unique(`${scope.member?.fam.base ?? scope.cls}__${slug(n.name)}`, scope.taken, "-");

  /** Emite un nodo de la unidad (pantalla o variante). `rel` es su ruta desde la raíz de la unidad. */
  function emit(l: LNode, parent: LNode | null, scope: Scope, rel: string, depth: number): string {
    const n = l.node;
    const pad = "  ".repeat(depth);
    if (n.instanceOf && byComp.has(n.instanceOf)) return emitInstance(l, parent, scope, rel, depth);
    const isRoot = rel === "";
    const cls = isRoot ? scope.cls : elementClass(scope, n);
    let decls = nodeDecls(ui, l, parent, tk, warn);
    if (isRoot && scope.screen) decls = decls.filter(([p]) => p !== "width" && p !== "height" && p !== "flex-shrink").concat([["width", "100%"], ["min-height", `${Math.round(l.h)}px`]]);
    if (isRoot && !n.layout && !decls.some(([k]) => k === "position")) decls.push(["position", "relative"]);
    const full = decls;
    const styled = withTextStyle(n, decls);
    const selector = isRoot && !scope.screen ? `.${cls}` : scope.under ? `${scope.under} .${cls}` : `.${cls}`;
    scope.elements.set(rel, { sel: isRoot ? "" : ` .${cls}`, decls: full });
    scope.css.push(rule(selector, styled.decls));

    const mem = scope.member?.mem;
    let attrs = `${isRoot && !scope.screen ? "className={clase}" : attr("className", cls + styled.extra)}${modeAttr(n)}`;
    if (scope.screen) attrs += navAttrs(n.interactions, n.name, scope);
    if (isRoot && !scope.screen) attrs += " {...eventos}";
    let out: string;
    if (n.type === "text") {
      addFamily(n.fontFamily);
      const prop = mem?.text.get(rel);
      const own = n.runs?.length ? richText(n) : `{${q(n.text ?? "")}}`;
      const content = !prop ? own : n.runs?.length ? `{${prop} === undefined ? <>${own}</> : ${prop}}` : `{${prop} ?? ${q(n.text ?? "")}}`;
      out = `${pad}<p ${attrs}>${content}</p>`;
    } else if (n.type === "image") {
      const name = image(n.assetId, n.name);
      const prop = mem?.image.get(rel);
      const src = name ? imageImports(name, scope) : null;
      const value = prop ? `${prop} ?? ${src ?? q("")}` : src;
      out = value ? `${pad}<img ${attrs} src={${value}} ${attr("alt", n.name)} />` : `${pad}<div ${attrs} />`;
      if (value) scope.css.push(rule(`${selector}`, [["object-fit", n.fit === "fill" ? "fill" : n.fit]]));
    } else if (inlineShape(n)) {
      const w = Math.max(1, l.w), h = Math.max(1, l.h);
      out = `${pad}<div ${attrs}>\n${pad}  <svg viewBox="0 0 ${fmt(w)} ${fmt(h)}" preserveAspectRatio="none" width="100%" height="100%" overflow="visible" display="block">\n${pad}    <polygon points="${polygon(n, w, h)}" vectorEffect="non-scaling-stroke" />\n${pad}  </svg>\n${pad}</div>`;
    } else if (!l.children.length) {
      out = `${pad}<div ${attrs} />`;
    } else {
      const tag = isRoot && scope.screen ? "main" : "div";
      const kids = l.children.map((c) => emit(c, l, scope, c.id, depth + 1)).join("\n");
      out = `${pad}<${tag} ${attrs}>\n${kids}\n${pad}</${tag}>`;
    }
    const show = mem?.show.get(rel);
    if (show) {
      const def = ui.nodes[l.rn.src]?.visible ?? true;
      out = `${pad}{(${show} ?? ${def}) && (\n${out}\n${pad})}`;
    }
    return out;
  }

  /** Una instancia: el componente con las propiedades que cambian y las reglas CSS de lo que difiere. */
  function emitInstance(l: LNode, parent: LNode | null, scope: Scope, rel: string, depth: number): string {
    const { fam, mem } = byComp.get(l.node.instanceOf!)!;
    const member = build(fam, mem);
    const n = l.node; const pad = "  ".repeat(depth);
    const isRoot = rel === "";
    const cls = isRoot ? scope.cls : elementClass(scope, n);
    scope.imports.add(fam.name);
    const at = isRoot ? `.${cls}` : scope.under ? `${scope.under} .${cls}` : `.${cls}`;
    const own = `${at}.${fam.base}`;

    // reglas de la caja
    const decls = nodeDecls(ui, l, parent, tk, warn);
    const canon = member.elements.get("")!.decls;
    scope.css.push(rule(own, diffDecls(canon, decls)));
    scope.elements.set(rel, { sel: ` .${cls}.${fam.base}`, decls });

    const attrs: string[] = [attr("className", cls)];
    if (n.mode && modeSlug.has(n.mode)) attrs.push(`modo=${q(modeSlug.get(n.mode)!)}`);
    for (const [k, name] of fam.variantNames) { const v = mem.comp.variant?.[k]; if (v !== undefined) attrs.push(attr(name, v)); }

    // contenido que difiere
    const present = new Map<string, { l: LNode; parent: LNode }>();
    const collect = (x: LNode) => { for (const c of x.children) { present.set(relOf(c.id, l.id), { l: c, parent: x }); if (!c.node.instanceOf) collect(c); } };
    collect(l);
    const slots = new Set<string>();
    for (const { rel: r, l: base } of componentNodes(mem.l)) {
      const hit = present.get(r);
      const show = mem.show.get(r);
      const def = ui.nodes[base.rn.src]?.visible ?? true;
      if (show && !!hit !== def) attrs.push(`${show}={${!!hit}}`);
      if (!hit) continue;
      const other = hit.l;
      if (base.node.type === "text" && other.node.text !== base.node.text && mem.text.has(r)) attrs.push(attr(mem.text.get(r)!, other.node.text ?? ""));
      if (base.node.type === "image" && other.node.assetId !== base.node.assetId && mem.image.has(r)) {
        const name = image(other.node.assetId, other.node.name);
        if (name) attrs.push(`${mem.image.get(r)}={${imageImports(name, scope)}}`);
      }
      if (base.node.instanceOf && mem.slot.has(r) && differs(base, other)) {
        slots.add(r);
        const inner: Scope = { ...scope, under: at, css: scope.css, elements: new Map() };
        attrs.push(`${mem.slot.get(r)}={\n${emit(other, hit.parent, inner, `ranura/${r}`, depth + 2)}\n${pad}  }`);
        scope.usesNav ||= inner.usesNav;
      }
    }
    // estilos que difieren dentro de la instancia
    for (const [r, element] of member.elements) {
      if (!r || [...slots].some((s) => r === s || r.startsWith(s + "/"))) continue;
      const hit = present.get(r) ?? deep(l, r);
      if (!hit) continue;
      const changed = diffDecls(element.decls, nodeDecls(ui, hit.l, hit.parent, tk, warn));
      if (changed.length) scope.css.push(rule(`${own}${element.sel}`, changed));
    }

    // interacciones
    if (scope.screen) {
      const list = nodeInteractions(ui, n.id.includes("/") ? l.rn.src : n.id);
      const variant = list.filter((i) => i.action === "variant");
      if (variant.length && JSON.stringify(variant.map(interactionData)) !== JSON.stringify(member.interactions.map(interactionData))) attrs.push(`interacciones={${interactionsCode(fam, variant)}}`);
      const nav = navAttrs(n.interactions, n.name, scope).trim();
      if (nav) attrs.push(nav);
    } else if (isInteractive(fam)) attrs.push("estatico");

    const one = `${pad}<${fam.name} ${attrs.join(" ")} />`;
    const show = scope.member?.mem.show.get(rel);
    const slot = scope.member?.mem.slot.get(rel);
    let out = slot ? `${pad}{${slot} ?? (\n${one}\n${pad})}` : one;
    if (show) out = `${pad}{(${show} ?? ${ui.nodes[l.rn.src]?.visible ?? true}) && (\n${slot ? `${pad}<>\n${out}\n${pad}</>` : out}\n${pad})}`;
    return out;
  }

  /** Busca un elemento de una instancia dentro de instancias anidadas. */
  function deep(inst: LNode, rel: string): { l: LNode; parent: LNode } | undefined {
    let found: { l: LNode; parent: LNode } | undefined;
    const walk = (x: LNode) => { for (const c of x.children) { if (found) return; if (relOf(c.id, inst.id) === rel) found = { l: c, parent: x }; else walk(c); } };
    walk(inst);
    return found;
  }

  const interactionData = (i: Interaction) => ({ t: i.trigger, d: i.delay, v: i.variant ?? {} });
  const interactionsCode = (fam: Family, list: Interaction[]) => `[${list.map((i) => {
    const v = Object.entries(i.variant ?? {}).map(([k, val]) => [fam.variantNames.get(k), val] as const).filter(([k]) => k);
    return `{ cuando: ${q(i.trigger)}, ms: ${Math.round(i.delay)}, variante: { ${v.map(([k, val]) => `${k}: ${q(val)}`).join(", ")} } }`;
  }).join(", ")}]`;

  // ----- componentes -----
  const isInteractive = (fam: Family) => fam.members.some((x) => x.interactions.length)
    || Object.values(ui.nodes).some((n) => n.instanceOf && fam.members.some((x) => x.comp.id === n.instanceOf) && n.interactions.some((i) => i.action === "variant"));
  const built = new Set<string>();
  const componentScopes = new Map<string, { imports: Set<string>; assets: Set<string> }>();
  function build(fam: Family, mem: Member): Member {
    if (built.has(mem.comp.id)) return mem;
    built.add(mem.comp.id);
    const shared = componentScopes.get(fam.key) ?? { imports: new Set<string>(), assets: new Set<string>() };
    componentScopes.set(fam.key, shared);
    const scope: Scope = { cls: mem.cls, under: `.${mem.cls}`, taken: new Set(), css: mem.css, elements: mem.elements, imports: shared.imports, assets: shared.assets, member: { fam, mem }, usesNav: false, timers: [] };
    scope.taken.add(mem.cls);
    mem.jsx = emit(mem.l, null, scope, "", 2);
    return mem;
  }
  for (const { fam, mem } of byComp.values()) build(fam, mem);

  // ----- pantallas -----
  const screenFiles: { path: string; data: string }[] = [];
  const screenList: ReactProject["screens"] = [];
  for (const s of pages) {
    const info = screenNames.get(s.id)!;
    const l = layoutRoot(ui, s.id, m); if (!l) continue;
    const scope: Scope = { cls: info.cls, under: "", taken: new Set([info.cls]), css: [], elements: new Map(), imports: new Set(), assets: new Set(), screen: true, usesNav: false, timers: [] };
    const jsx = emit(l, null, scope, "", 2);
    // versiones adaptables: solo lo que cambia, por posición
    for (const v of variantsOf(ui, s.id)) {
      const lv = layoutRoot(ui, v.id, m); if (!lv) continue;
      const diffs: string[] = [];
      const rootDecls = (d: CssDecl[], h: number) => d.filter(([p]) => p !== "width" && p !== "height" && p !== "flex-shrink").concat([["width", "100%"], ["min-height", `${Math.round(h)}px`]]);
      const cmp = (a: LNode, ap: LNode | null, b: LNode | undefined, bp: LNode | null, sel: string) => {
        if (!b) { diffs.push(rule(sel, [["display", "none"]])); return; }
        const before = nodeDecls(ui, a, ap, tk, warn), after = nodeDecls(ui, b, bp, tk, warn);
        const changed = diffDecls(ap ? before : rootDecls(before, a.h), ap ? after : rootDecls(after, b.h)).filter(([p, val]) => !(p === "position" && val === "unset"));
        if (changed.length) diffs.push(rule(sel, changed));
        if (a.node.type === "text" && a.node.text !== b.node.text) warn(`En la versión adaptable «${v.name}» cambia el texto de «${a.node.name}»: el código conserva el de la pantalla base.`);
        if (a.node.instanceOf) return; // el interior lo pone el componente
        // las capas se emparejan por nombre y tipo, en orden
        const pool = new Map<string, LNode[]>();
        for (const k of b.children) { const key = `${k.node.type}|${k.node.name}`; (pool.get(key) ?? pool.set(key, []).get(key)!).push(k); }
        a.children.forEach((k, i) => {
          const element = scope.elements.get(k.id);
          cmp(k, a, pool.get(`${k.node.type}|${k.node.name}`)?.shift(), b, element ? `.${info.cls} ${element.sel.trim()}` : `${sel} > :nth-child(${i + 1})`);
        });
        if ([...pool.values()].some((x) => x.length)) warn(`La versión adaptable «${v.name}» tiene capas que la pantalla base no tiene: no se incluyeron.`);
      };
      cmp(l, null, lv, null, `.${info.cls}`);
      if (diffs.length) scope.css.push(`@media (min-width: ${Math.round(v.responsive!.minWidth)}px) {\n${diffs.join("\n").replace(/^/gm, "  ")}\n}`);
    }
    const imports = [
      ...[...scope.imports].sort().map((n) => `import { ${n} } from "../components/${n}";`),
      ...[...scope.assets].sort().map((n) => `import ${n} from "../assets/${[...images.values()].find((i) => i.name === n)!.file}";`),
      ...(scope.usesNav ? ['import { useNav } from "../nav";'] : []),
      `import "./${info.name}.css";`,
    ];
    const hooks = [
      ...(scope.usesNav ? ["  const nav = useNav();"] : []),
      ...(scope.timers.length ? [`  useEffect(() => {\n    const esperas = [${scope.timers.join(", ")}];\n    return () => esperas.forEach(clearTimeout);\n  }, []);`] : []),
    ];
    if (scope.timers.length) imports.unshift('import { useEffect } from "react";');
    screenFiles.push({ path: `src/screens/${info.name}.tsx`, data: `${imports.join("\n")}\n\n/** Pantalla «${comment(s.name)}» (${Math.round(l.w)} × ${Math.round(l.h)}). */\nexport function ${info.name}() {\n${hooks.length ? hooks.join("\n") + "\n" : ""}  return (\n${jsx}\n  );\n}\n` });
    screenFiles.push({ path: `src/screens/${info.name}.css`, data: scope.css.filter(Boolean).join("\n\n") + "\n" });
    screenList.push({ name: info.name, route: info.route, id: s.id });
  }

  // ----- archivos de componentes -----
  const componentFiles: { path: string; data: string }[] = [];
  let usesStates = false;
  for (const fam of families.values()) {
    if (!fam.members.length) continue;
    const shared = componentScopes.get(fam.key)!;
    const propLines = [
      ...[...fam.variantNames].map(([k, name]) => `  ${name}?: ${(fam.variantProps[k] ?? []).map(q).join(" | ") || "string"};`),
      ...[...fam.props].map(([name, p]) => `  ${name}?: ${p.type};`),
    ];
    const interactive = isInteractive(fam);
    usesStates ||= interactive;
    const variantNames = [...fam.variantNames];
    const def = fam.members[0].comp.variant ?? {};
    const destructured = [...variantNames.map(([k, name]) => `${name}: ${name}Base = ${q(def[k] ?? fam.variantProps[k]?.[0] ?? "")}`), ...fam.props.keys(), "className", "modo", ...(interactive ? ["interacciones", "estatico"] : []), "...resto"];
    const match = (mem: Member) => variantNames.map(([k, name]) => `variante.${name} === ${q(mem.comp.variant?.[k] ?? "")}`).join(" && ") || "true";
    const ret = (mem: Member) => `return (\n${mem.jsx}\n  );`;
    const body = [
      ...fam.members.slice(1).map((mem) => `  if (${match(mem)}) {\n    ${ret(mem).replace(/\n/g, "\n  ")}\n  }`),
      `  ${ret(fam.members[0])}`,
    ].join("\n");
    const variantClass = fam.members.slice(1).reduce((rest, mem) => `${match(mem)} ? ${q(mem.cls)} : ${rest}`, q(fam.members[0].cls));
    const classList = [...(variantClass === q(fam.base) ? [] : [variantClass]), q(fam.base), "className"].join(", ");
    const variantObject = `{ ${variantNames.map(([, name]) => `${name}: ${name}Base`).join(", ")} }`;
    const table = fam.members.filter((x) => x.interactions.length).map((mem) => `  if (${match(mem)}) return ${interactionsCode(fam, mem.interactions)};`).join("\n");
    const events = interactive
      ? `  const [variante, propios] = useEstados(${variantObject}, estatico ? () => [] : interacciones ? () => interacciones : porDefecto, resto);\n  const eventos = { ...resto, ...propios, ...(modo ? { "data-modo": modo } : {}) };`
      : `${variantNames.length ? `  const variante = ${variantObject};\n` : ""}  const eventos = { ...resto, ...(modo ? { "data-modo": modo } : {}) };`;
    const imports = [
      ...([...fam.props.values()].some((p) => p.type === "ReactNode") ? ['import type { HTMLAttributes, ReactNode } from "react";'] : ['import type { HTMLAttributes } from "react";']),
      ...[...shared.imports].filter((n) => n !== fam.name).sort().map((n) => `import { ${n} } from "./${n}";`),
      ...[...shared.assets].sort().map((n) => `import ${n} from "../assets/${[...images.values()].find((i) => i.name === n)!.file}";`),
      ...(interactive ? [`import { useEstados, type Interaccion } from "../estados";`] : []),
      `import "./${fam.name}.css";`,
    ];
    const code = `${imports.join("\n")}\n
export interface ${fam.name}Props extends HTMLAttributes<HTMLElement> {
${propLines.join("\n")}${propLines.length ? "\n" : ""}  /** Modo de color (variables) de este componente. */
  modo?: string;${interactive ? `
  /** Cambios de estado propios de este uso. */
  interacciones?: Interaccion[];
  /** Sin cambios de estado (dentro de otro componente). */
  estatico?: boolean;` : ""}
}
${interactive ? `\nfunction porDefecto(variante: Record<string, string>): Interaccion[] {\n${table}\n  return [];\n}\n` : ""}
/** Componente «${comment(fam.members[0].comp.setId ? ui.componentSets[fam.members[0].comp.setId]?.name ?? fam.name : fam.members[0].comp.name)}». */
export function ${fam.name}({ ${destructured.join(", ")} }: ${fam.name}Props) {
${events}
  const clase = [${classList}].filter(Boolean).join(" ");
${body}
}
`;
    componentFiles.push({ path: `src/components/${fam.name}.tsx`, data: code });
    componentFiles.push({ path: `src/components/${fam.name}.css`, data: fam.members.flatMap((x) => x.css).filter(Boolean).join("\n\n") + "\n" });
  }

  // ----- estilos compartidos y tipografías -----
  const fontFiles: { path: string; data: Uint8Array }[] = [];
  const faces: string[] = [];
  let inter = false;
  const fontTaken = new Set<string>();
  for (const s of Object.values(ui.styles.texts)) addFamily(s.fontFamily);
  for (const css of families_) {
    if (css === APP_INTER) { inter = true; continue; }
    const family = css.split(",")[0].replace(/['"]/g, "").trim();
    if (/^(serif|sans-serif|monospace|system-ui|Georgia|Courier New|Impact|Trebuchet MS|Arial)$/i.test(family)) continue;
    const files = o.font?.(family);
    if (!files?.length) { warn(`La tipografía «${family}» no va en el proyecto: tiene que estar instalada donde se abra.`); continue; }
    for (const f of files) {
      const file = `${unique(`${slug(family)}${f.bold ? "-bold" : ""}${f.italic ? "-italic" : ""}`, fontTaken, "-")}.ttf`;
      fontFiles.push({ path: `src/assets/fonts/${file}`, data: f.bytes });
      faces.push(`@font-face {\n  font-family: ${q(family)};\n  src: url("./assets/fonts/${file}");\n  font-weight: ${f.bold ? 700 : 400};\n  font-style: ${f.italic ? "italic" : "normal"};\n}`);
    }
  }
  const [first, ...otherModes] = ui.styles.modes;
  const vars = (mode: string) => [...tk.colors].map(([id, name]) => [`--${name}`, String(colorIn(ui, ui.styles.colors[id], mode)).replace(/[;{}<>]/g, "")] as CssDecl);
  const tokens = [
    ...faces,
    tk.colors.size && first ? `:root,\n[data-modo=${q(modeSlug.get(first.id)!)}] {\n${cssText(vars(first.id), "  ")}\n}` : "",
    ...otherModes.map((md) => (tk.colors.size ? `[data-modo=${q(modeSlug.get(md.id)!)}] {\n${cssText(vars(md.id), "  ")}\n}` : "")),
    ...Object.values(ui.styles.texts).map((s) => rule(`.${textStyleClass.get(s.id)}`, textStyleDecls(s))),
    "*,\n*::before,\n*::after {\n  box-sizing: border-box;\n}",
    "body {\n  margin: 0;\n}",
    "img {\n  display: block;\n}",
    "[role=\"link\"] {\n  cursor: pointer;\n}",
    ".pantalla {\n  overflow-x: hidden;\n}",
    "@keyframes entra-dissolve {\n  from { opacity: 0; }\n}\n@keyframes entra-slide-left {\n  from { transform: translateX(100%); }\n}\n@keyframes entra-slide-right {\n  from { transform: translateX(-100%); }\n}\n@keyframes entra-slide-up {\n  from { transform: translateY(100%); }\n}\n@keyframes entra-slide-down {\n  from { transform: translateY(-100%); }\n}",
  ].filter(Boolean).join("\n\n") + "\n";

  const startRoute = start ? screenNames.get(start.id)!.route : "";
  const activeMode = ui.styles.activeMode !== first?.id ? modeSlug.get(ui.styles.activeMode) : undefined;
  const app = `import { useCallback, useEffect, useMemo, useState, type ComponentType } from "react";
import { NavContext, type Transicion } from "./nav";
${screenList.map((s) => `import { ${s.name} } from "./screens/${s.name}";`).join("\n")}

const PANTALLAS: Record<string, ComponentType> = {
${screenList.map((s) => `  ${q(s.route)}: ${s.name},`).join("\n")}
};
const INICIO = ${q(startRoute)};
const leer = () => { const r = decodeURIComponent(location.hash.replace(/^#\\/?/, "")); return PANTALLAS[r] ? r : INICIO; };

/** Navega entre las pantallas con los enlaces del prototipo. La dirección (#/pantalla) permite usar «Atrás». */
export function App() {
  const [ruta, setRuta] = useState(leer);
  const [transicion, setTransicion] = useState<Transicion | null>(null);
  useEffect(() => {
    const cambiar = () => setRuta(leer());
    addEventListener("popstate", cambiar);
    return () => removeEventListener("popstate", cambiar);
  }, []);
  const ir = useCallback((destino: string, t?: Transicion) => {
    if (destino === leer()) return;
    history.pushState({ atras: true }, "", "#/" + destino);
    setTransicion(t && t.tipo !== "instant" ? t : null);
    setRuta(destino);
  }, []);
  const atras = useCallback(() => {
    if (history.state?.atras) history.back();
  }, []);
  const nav = useMemo(() => ({ ir, atras }), [ir, atras]);
  const Pantalla = PANTALLAS[ruta];
  return (
    <NavContext.Provider value={nav}>
      <div className="pantalla"${activeMode ? ` data-modo=${q(activeMode)}` : ""}>
        <div key={ruta} style={transicion ? { animation: \`entra-\${transicion.tipo} \${transicion.ms}ms \${transicion.curva} both\` } : undefined}>
          {Pantalla && <Pantalla />}
        </div>
      </div>
    </NavContext.Provider>
  );
}
`;
  const nav = `import { createContext, useContext, type KeyboardEvent, type MouseEvent } from "react";

export interface Transicion {
  tipo: "instant" | "dissolve" | "slide-left" | "slide-right" | "slide-up" | "slide-down";
  ms: number;
  curva: string;
}
export interface Navegacion {
  ir: (destino: string, transicion?: Transicion) => void;
  atras: () => void;
}
export const NavContext = createContext<Navegacion>({ ir: () => {}, atras: () => {} });
/** La navegación y \`enlace\`, que convierte un elemento en un enlace que se puede tocar o usar con el teclado. */
export function useNav() {
  const nav = useContext(NavContext);
  const enlace = (accion: () => void) => ({
    role: "link",
    tabIndex: 0,
    onClick: (e: MouseEvent) => {
      e.stopPropagation();
      accion();
    },
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key === "Enter") accion();
    },
  });
  return { ...nav, enlace };
}
`;
  const estados = `import { useEffect, useState, type HTMLAttributes, type PointerEvent } from "react";

export interface Interaccion {
  cuando: "click" | "hover" | "press" | "after";
  ms: number;
  variante: Record<string, string>;
}
${usesStates ? `
/** Variante que se ve: la elegida (clic o tiempo) y, encima, la momentánea (cursor o presión). */
export function useEstados<T extends Record<string, string>>(
  inicial: T,
  lista: (variante: Record<string, string>) => Interaccion[],
  propios: HTMLAttributes<HTMLElement>,
) {
  const [elegida, setElegida] = useState<Record<string, string>>({});
  const [encima, setEncima] = useState<Record<string, string>>({});
  const [presionada, setPresionada] = useState<Record<string, string>>({});
  const base = { ...inicial, ...elegida };
  const interacciones = lista(base);
  const de = (cuando: Interaccion["cuando"]) => interacciones.find((i) => i.cuando === cuando);
  const despues = de("after");
  const clave = JSON.stringify([base, despues]);
  useEffect(() => {
    if (!despues) return;
    const espera = setTimeout(() => setElegida(despues.variante), despues.ms);
    return () => clearTimeout(espera);
  }, [clave]);
  const eventos: HTMLAttributes<HTMLElement> = {
    onClick: (e) => {
      const i = de("click");
      if (i) {
        setEncima({});
        setElegida(i.variante);
      }
      propios.onClick?.(e as never);
    },
    onPointerEnter: (e) => {
      const i = de("hover");
      if (i) setEncima(i.variante);
      propios.onPointerEnter?.(e as PointerEvent<HTMLElement>);
    },
    onPointerDown: (e) => {
      const i = de("press");
      if (i) setPresionada(i.variante);
      propios.onPointerDown?.(e as PointerEvent<HTMLElement>);
    },
    onPointerUp: () => setPresionada({}),
    onPointerCancel: () => setPresionada({}),
    onPointerLeave: () => {
      setEncima({});
      setPresionada({});
    },
  };
  return [{ ...base, ...encima, ...presionada } as T, eventos] as const;
}
` : ""}`;

  const pkgName = slug(o.name ?? "diseno");
  const pkg = JSON.stringify({
    name: pkgName, private: true, version: "0.0.0", type: "module",
    scripts: { dev: "vite", build: "tsc --noEmit && vite build", preview: "vite preview" },
    dependencies: { react: "^19.0.0", "react-dom": "^19.0.0", ...(inter ? { "@fontsource-variable/inter": "^5.0.0" } : {}) },
    devDependencies: { "@types/react": "^19.0.0", "@types/react-dom": "^19.0.0", "@vitejs/plugin-react": "^6.0.0", typescript: "^5.9.0", vite: "^8.0.0" },
  }, null, 2) + "\n";
  const main = `import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
${inter ? 'import "@fontsource-variable/inter";\n' : ""}import "./tokens.css";
import { App } from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
`;
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const readme = `# ${comment(o.name ?? "Diseño")}

Proyecto de React exportado desde Estudio Creativo.

\`\`\`
npm install
npm run dev      # para verlo
npm run build    # para publicarlo (carpeta dist)
\`\`\`

- \`src/screens\`: una pantalla por archivo.
- \`src/components\`: los componentes, con sus variantes y propiedades.
- \`src/tokens.css\`: colores (y sus modos) y estilos de texto compartidos.
${warnings.length ? `\n## Lo que no se tradujo igual\n\n${warnings.map((w) => `- ${comment(w)}`).join("\n")}\n` : ""}`;

  const files: ReactProject["files"] = [
    { path: "package.json", data: pkg },
    { path: "README.md", data: readme },
    { path: "index.html", data: `<!doctype html>\n<html lang="es">\n  <head>\n    <meta charset="utf-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1" />\n    <title>${esc(o.name ?? "Diseño")}</title>\n  </head>\n  <body>\n    <div id="root"></div>\n    <script type="module" src="/src/main.tsx"></script>\n  </body>\n</html>\n` },
    { path: "vite.config.ts", data: `import { defineConfig } from "vite";\nimport react from "@vitejs/plugin-react";\n\nexport default defineConfig({ plugins: [react()], base: "./" });\n` },
    { path: "tsconfig.json", data: JSON.stringify({ compilerOptions: { target: "ES2022", lib: ["ES2022", "DOM", "DOM.Iterable"], module: "ESNext", moduleResolution: "bundler", jsx: "react-jsx", strict: true, noEmit: true, skipLibCheck: true, isolatedModules: true }, include: ["src"] }, null, 2) + "\n" },
    { path: "src/vite-env.d.ts", data: '/// <reference types="vite/client" />\n' },
    { path: "src/main.tsx", data: main },
    { path: "src/App.tsx", data: app },
    { path: "src/nav.tsx", data: nav },
    { path: "src/estados.ts", data: estados },
    { path: "src/tokens.css", data: tokens },
    ...screenFiles, ...componentFiles,
    ...[...images.values()].map((i) => ({ path: `src/assets/${i.file}`, data: i.data })),
    ...fontFiles,
  ];
  return { files, warnings, screens: screenList };
}
