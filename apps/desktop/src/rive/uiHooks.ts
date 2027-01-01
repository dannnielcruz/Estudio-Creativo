/** Texto e imágenes de una pantalla de UI/Web para Rive, con las mismas medidas que el SVG que pinta la app. */
import { rectPath, renderLayouts, runWeight, type LNode, type RiveUiHooks, type RiveUiText, type StudioDocument, type Subpath } from "@estudio/document";
import { createCanvas, loadImage } from "../render";
import { outlineRun, TextToPathError } from "../textToPath";
import { measurer } from "../uiActions";

const IMAGE_SCALE = 2;

async function uiText(l: LNode): Promise<RiveUiText[] | null> {
  const n = l.node, fill = typeof n.fill === "string" ? n.fill : "#000000";
  const out: RiveUiText[] = [];
  const bar = (x: number, y: number, w: number, h: number): Subpath[] => rectPath(w, h, 0).map((s) => ({ ...s, nodes: s.nodes.map((p) => ({ ...p, x: p.x + x, y: p.y + y })) }));
  try {
    if (l.rows) {
      for (const row of l.rows) {
        const base = row.top + (row.height - row.size) / 2 + row.size * 0.8;
        for (const s of row.segments) {
          const st = s.style, x = row.x + s.x, y = base + s.shift, color = st.color === "#000000" && typeof n.fill !== "string" ? fill : st.color;
          const run = await outlineRun({ fontFamily: st.fontFamily, bold: (st.weight || runWeight(n.fontWeight, st.bold)) >= 600, italic: st.italic, size: s.size }, s.text, x, y, st.letterSpacing + st.kern, s.sx, s.sy);
          const t = Math.max(1, s.size / 15);
          const lines = [st.underline && bar(x, y + s.size * 0.12, run.width, t), st.strike && bar(x, y - s.size * 0.28, run.width, t)].flatMap((q) => q || []);
          out.push({ color, subpaths: [...run.subpaths, ...lines] });
        }
      }
      return out;
    }
    const lh = n.fontSize * n.lineHeight, base = (lh - n.fontSize) / 2 + n.fontSize * 0.8;
    const style = { fontFamily: n.fontFamily, bold: n.fontWeight >= 600, italic: false, size: n.fontSize };
    for (const [i, line] of (l.lines ?? [n.text]).entries()) {
      let x = 0;
      if (n.textAlign === "center" || n.textAlign === "right") {
        const { width } = await outlineRun(style, line, 0, 0, n.letterSpacing);
        x = n.textAlign === "center" ? (l.w - width) / 2 : l.w - width;
      }
      const run = await outlineRun(style, line, x, base + i * lh, n.letterSpacing);
      const under = n.underline ? bar(x, base + i * lh + n.fontSize * 0.12, run.width, Math.max(1, n.fontSize / 15)) : [];
      out.push({ color: fill, subpaths: [...run.subpaths, ...under] });
    }
    return out;
  } catch (e) {
    if (e instanceof TextToPathError) return null;
    throw e;
  }
}

export function riveUiHooks(doc: StudioDocument): RiveUiHooks {
  return {
    measurer,
    text: uiText,
    async image(l) {
      const pad = Math.ceil(Math.max(0, ...l.node.effects.map((e) =>
        e.kind === "blur" ? e.radius * 2 : Math.max(Math.abs(e.x), Math.abs(e.y)) + e.blur + Math.max(0, e.spread)), l.node.strokeWidth / 2));
      const w = Math.max(1, Math.ceil(l.w) + pad * 2), h = Math.max(1, Math.ceil(l.h) + pad * 2);
      const leaf: LNode = { ...l, x: pad, y: pad, ax: pad, ay: pad, children: [], node: { ...l.node, opacity: 1, visible: true } };
      const { defs, body } = renderLayouts([leaf], { assets: doc.assets, measurer });
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w * IMAGE_SCALE}" height="${h * IMAGE_SCALE}" viewBox="0 0 ${w} ${h}"><defs>${defs}</defs>${body}</svg>`;
      const img = await loadImage("data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg));
      const c = createCanvas(w * IMAGE_SCALE, h * IMAGE_SCALE);
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      const blob = await new Promise<Blob>((res, rej) => c.toBlob((v) => (v ? res(v) : rej(new Error("No se pudo crear la imagen"))), "image/png"));
      return { bytes: new Uint8Array(await blob.arrayBuffer()), pxWidth: c.width, pxHeight: c.height, x: -pad, y: -pad, width: w, height: h };
    },
  };
}
