import { textToHtml } from "./textruns";
import { cssDecls, cssText, type CssDecl } from "./css";
import { layoutRoot, approxMeasurer, type LNode, type Measurer } from "./layout";
import { duplicateNode, updateNode } from "./model";
import type { UiData, UiNode } from "./types";

/** Exportar a HTML/CSS (U3): una página por pantalla, con puntos de interrupción (@media) y enlaces del prototipo. Sin dependencias: HTML + CSS en línea. */

const slug = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "nodo";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

interface Tree { cls: string; node: UiNode; decls: CssDecl[]; kids: Tree[]; l: LNode }

function build(l: LNode, parent: LNode | null, used: Map<string, number>, isRoot: boolean): Tree | null {
  const n = l.node; if (!n.visible) return null;
  const b = slug(n.name); const k = (used.get(b) ?? 0) + 1; used.set(b, k);
  let decls = cssDecls(l, parent);
  if (isRoot) decls = decls.filter(([p]) => p !== "width" && p !== "height" && p !== "flex-shrink").concat([["width", "100%"], ["min-height", `${Math.round(l.h)}px`]]);
  const kids = l.children.map((c) => build(c, l, used, false)).filter((x): x is Tree => !!x);
  return { cls: k === 1 ? b : `${b}-${k}`, node: n, decls, kids, l };
}

/** Pantallas que son versiones responsivas de `rootId`, de menor a mayor ancho. */
export const variantsOf = (ui: UiData, rootId: string): UiNode[] =>
  Object.values(ui.nodes).filter((n) => n.responsive?.of === rootId && n.parentId === null).sort((a, b) => a.responsive!.minWidth - b.responsive!.minWidth);

/** Pantallas "base": las que no son variantes de otra. */
export const baseScreens = (ui: UiData, pageId?: string): UiNode[] => {
  const roots = (pageId ? ui.pages.filter((p) => p.id === pageId) : ui.pages).flatMap((p) => p.roots);
  return roots.map((id) => ui.nodes[id]).filter((n): n is UiNode => !!n && n.type === "frame" && !(n.responsive && ui.nodes[n.responsive.of]));
};

export interface HtmlOptions {
  measurer?: Measurer;
  /** Devuelve el `src` (data URL) de una imagen por id de asset. */
  asset?(id: string): string | undefined;
  /** Nombre de archivo para el destino de una interacción (por id de frame). Sin él, no se agregan enlaces. */
  fileFor?(frameId: string): string | undefined;
  lang?: string;
}

const RESET = "*,*::before,*::after{box-sizing:border-box}body{margin:0}img{display:block}";

/** Documento HTML de una pantalla con sus variantes responsivas. */
export function screenToHtml(ui: UiData, rootId: string, o: HtmlOptions = {}): string | null {
  const m = o.measurer ?? approxMeasurer;
  const lroot = layoutRoot(ui, rootId, m); if (!lroot) return null;
  const used = new Map<string, number>();
  const base = build(lroot, null, used, true); if (!base) return null;
  const rules: string[] = []; const html: string[] = [];
  const walk = (t: Tree, depth: number) => {
    const n = t.node; const pad = "  ".repeat(depth + 2);
    rules.push(`.${t.cls} {\n${cssText(t.decls, "  ")}\n}`);
    const go = n.interactions.find((i) => i.trigger === "click" && i.action === "navigate" && i.target);
    const href = go && o.fileFor ? o.fileFor(go.target!) : undefined;
    const extra = href ? ` data-href="${esc(href)}" role="link" tabindex="0"` : "";
    if (n.type === "text") { html.push(`${pad}<p class="${t.cls}"${n.hyphenate ? ` lang="${n.lang || "es"}"` : ""}${extra}>${textToHtml(n)}</p>`); return; }
    if (n.type === "image") { html.push(`${pad}<img class="${t.cls}" src="${n.assetId && o.asset?.(n.assetId) ? esc(o.asset(n.assetId)!) : ""}" alt="${esc(n.name)}"${extra}>`); return; }
    if (!t.kids.length) { html.push(`${pad}<div class="${t.cls}"${extra}></div>`); return; }
    html.push(`${pad}<${depth === 0 ? "main" : "div"} class="${t.cls}"${extra}>`); t.kids.forEach((k) => walk(k, depth + 1)); html.push(`${pad}</${depth === 0 ? "main" : "div"}>`);
  };
  walk(base, 0);

  // variantes responsivas: solo lo que cambia, por posición en el árbol
  const media: string[] = [];
  for (const v of variantsOf(ui, rootId)) {
    const lv = layoutRoot(ui, v.id, m); if (!lv) continue;
    const vt = build(lv, null, new Map(), true); if (!vt) continue;
    const diffs: string[] = [];
    const cmp = (a: Tree, b: Tree | undefined) => {
      if (!b) { diffs.push(`  .${a.cls} {\n    display: none;\n  }`); return; }
      const am = new Map(a.decls), bm = new Map(b.decls); const ch: CssDecl[] = [];
      for (const [p, val] of bm) if (am.get(p) !== val) ch.push([p, val]);
      for (const p of am.keys()) if (!bm.has(p) && p !== "position") ch.push([p, "unset"]);
      if (ch.length) diffs.push(`  .${a.cls} {\n${cssText(ch, "    ")}\n  }`);
      a.kids.forEach((k, i) => cmp(k, b.kids[i]));
    };
    cmp(base, vt);
    if (diffs.length) media.push(`@media (min-width: ${Math.round(v.responsive!.minWidth)}px) {\n${diffs.join("\n")}\n}`);
  }
  const needsLinks = html.some((h) => h.includes("data-href"));
  const script = needsLinks ? `\n  <script>document.querySelectorAll("[data-href]").forEach(function(e){e.style.cursor="pointer";var go=function(){location.href=e.getAttribute("data-href")};e.addEventListener("click",go);e.addEventListener("keydown",function(ev){if(ev.key==="Enter")go()})})</script>` : "";
  return `<!doctype html>
<html lang="${o.lang ?? "es"}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(ui.nodes[rootId].name)}</title>
  <style>
${RESET}
${[...rules, ...media].join("\n")}
  </style>
</head>
<body>
${html.join("\n")}${script}
</body>
</html>
`;
}

/** Archivos de un sitio estático: una página por pantalla base (la de inicio del prototipo se llama index.html). */
export function siteFiles(ui: UiData, o: HtmlOptions & { pageId?: string } = {}): { path: string; data: string }[] {
  const screens = baseScreens(ui, o.pageId); if (!screens.length) return [];
  const start = screens.find((s) => s.flowStart) ?? screens[0];
  const names = new Map<string, string>(); const taken = new Set<string>();
  for (const s of screens) {
    let f = s.id === start.id ? "index" : slug(s.name); let i = 2; const b = f;
    while (taken.has(f)) f = `${b}-${i++}`;
    taken.add(f); names.set(s.id, `${f}.html`);
  }
  // un destino que sea variante apunta a su pantalla base
  const fileFor = (id: string) => names.get(id) ?? (ui.nodes[id]?.responsive ? names.get(ui.nodes[id].responsive!.of) : undefined);
  const out: { path: string; data: string }[] = [];
  for (const s of screens) { const html = screenToHtml(ui, s.id, { ...o, fileFor }); if (html) out.push({ path: names.get(s.id)!, data: html }); }
  return out;
}

/** Convierte una pantalla en variante responsiva de otra (o la deja suelta con `of = null`). */
export function setResponsive(ui: UiData, frameId: string, of: string | null, minWidth = 768): UiData {
  const n = ui.nodes[frameId]; if (!n || n.parentId !== null) return ui;
  if (of === null) { const { responsive: _r, ...rest } = n; void _r; return { ...ui, nodes: { ...ui.nodes, [frameId]: rest as UiNode } }; }
  const base = ui.nodes[of]; if (!base || of === frameId || base.parentId !== null || base.responsive) return ui;
  return { ...ui, nodes: { ...ui.nodes, [frameId]: { ...n, responsive: { of, minWidth: Math.max(1, Math.min(10000, Math.round(minWidth))) } } } };
}
/** Crea una variante responsiva: copia de la pantalla con el ancho del punto de interrupción, a la derecha de la base. */
export function addResponsiveVariant(ui: UiData, baseId: string, minWidth: number): { ui: UiData; id: string | null } {
  const base = ui.nodes[baseId]; if (!base || base.parentId !== null || base.responsive) return { ui, id: null };
  const right = Math.max(...Object.values(ui.nodes).filter((n) => n.parentId === null).map((n) => n.x + n.w));
  const r = duplicateNode(ui, baseId, { x: 0, y: 0 }); if (!r.id) return { ui, id: null };
  const w = Math.max(1, Math.round(minWidth));
  const next = updateNode(r.ui, r.id, { name: `${base.name} · ${w}`, x: right + 120, y: base.y, w, sizeW: "fixed", flowStart: false, responsive: { of: baseId, minWidth: w } });
  return { ui: next, id: r.id };
}
export const BREAKPOINTS: { id: string; name: string; minWidth: number }[] = [
  { id: "tablet", name: "Tableta (768)", minWidth: 768 }, { id: "laptop", name: "Portátil (1024)", minWidth: 1024 }, { id: "desktop", name: "Escritorio (1280)", minWidth: 1280 }, { id: "wide", name: "Pantalla ancha (1536)", minWidth: 1536 },
];
