/**
 * Cuentagotas propio: lee el color que se ve en un punto de la app.
 * El `EyeDropper` del sistema no existe en Mac (WKWebView) ni en Android, así que no se usa.
 */
import { useApp } from "../store";
import { rgbToHex } from "./math";

const SVG_PROPS = ["fill", "stroke", "stroke-width", "opacity", "fill-opacity", "stroke-opacity", "display", "visibility"] as const;

/** Los SVG (Vector, UI/Web, Contenido) se rasterizan una vez al empezar, así los degradados dan su color real. */
export function prepareSvgs(): Map<Element, HTMLCanvasElement> {
  const out = new Map<Element, HTMLCanvasElement>();
  for (const svg of document.querySelectorAll<SVGSVGElement>(".app .ws svg")) {
    const r = svg.getBoundingClientRect();
    if (r.width < 120 || r.height < 120) continue;
    const clone = svg.cloneNode(true) as SVGSVGElement;
    const from = [svg, ...svg.querySelectorAll("*")];
    const to = [clone, ...clone.querySelectorAll("*")];
    from.forEach((el, i) => {
      const cs = getComputedStyle(el);
      for (const p of SVG_PROPS) (to[i] as SVGElement).style?.setProperty(p, cs.getPropertyValue(p));
    });
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.setAttribute("width", String(svg.clientWidth || r.width));
    clone.setAttribute("height", String(svg.clientHeight || r.height));
    clone.style.transform = "none";
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(r.width);
    canvas.height = Math.ceil(r.height);
    const img = new Image();
    img.onload = () => canvas.getContext("2d", { willReadFrequently: true })!.drawImage(img, 0, 0, canvas.width, canvas.height);
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(clone));
    out.set(svg, canvas);
  }
  return out;
}

/** Punto de pantalla → píxel del lienzo, teniendo en cuenta el zoom y el giro de la vista. */
function canvasPixel(el: HTMLCanvasElement, x: number, y: number): [number, number] | null {
  const st = useApp.getState();
  const r = el.getBoundingClientRect();
  const w = el.offsetWidth || r.width;
  const h = el.offsetHeight || r.height;
  const rot = el.closest(".ws-photo, .ws-vector") ? ((st.wsUi[st.workspace].view.rot ?? 0) * Math.PI) / 180 : 0;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const scale = r.width / (w * Math.abs(cos) + h * Math.abs(sin));
  const dx = (x - (r.left + r.width / 2)) / scale;
  const dy = (y - (r.top + r.height / 2)) / scale;
  const lx = dx * cos + dy * sin + w / 2;
  const ly = -dx * sin + dy * cos + h / 2;
  if (lx < 0 || ly < 0 || lx >= w || ly >= h) return null;
  return [Math.floor((lx * el.width) / w), Math.floor((ly * el.height) / h)];
}

const cssColor = (c: string): [number, number, number, number] | null => {
  const m = /^rgba?\(([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)(?:[,/ ]+([\d.]+))?\)/.exec(c);
  return m ? [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]] : null;
};

/** Color visible en (x, y): compone lo que hay debajo del punto, ignorando la capa del cuentagotas. */
export function sampleAt(x: number, y: number, svgs: Map<Element, HTMLCanvasElement>): string | null {
  const probe = document.createElement("canvas");
  probe.width = probe.height = 1;
  const ctx = probe.getContext("2d", { willReadFrequently: true })!;
  const stack = document.elementsFromPoint(x, y).filter((el) => !el.closest(".color-dropper"));
  const layers: (() => void)[] = [];
  const done = new Set<Element>();
  for (const el of stack) {
    let paint: (() => void) | null = null;
    let opaque = false;
    const svg = el instanceof SVGElement ? [...svgs.keys()].find((s) => s.contains(el)) : undefined;
    if (svg) {
      if (done.has(svg)) continue;
      done.add(svg);
      const bmp = svgs.get(svg)!;
      const r = svg.getBoundingClientRect();
      const px = bmp.getContext("2d")!.getImageData(Math.floor(x - r.left), Math.floor(y - r.top), 1, 1).data;
      if (px[3] > 0) paint = () => ctx.drawImage(bmp, Math.floor(x - r.left), Math.floor(y - r.top), 1, 1, 0, 0, 1, 1);
      opaque = px[3] > 250;
    } else if (el instanceof HTMLCanvasElement) {
      const p = canvasPixel(el, x, y);
      if (p) paint = () => ctx.drawImage(el, p[0], p[1], 1, 1, 0, 0, 1, 1);
    } else {
      const c = cssColor(getComputedStyle(el).backgroundColor);
      if (c && c[3] > 0) {
        paint = () => {
          ctx.fillStyle = `rgba(${c.join(",")})`;
          ctx.fillRect(0, 0, 1, 1);
        };
        opaque = c[3] > 0.98;
      }
    }
    if (!paint) continue;
    layers.push(paint);
    // Un lienzo opaco corta la búsqueda: se comprueba leyendo solo lo que aporta.
    if (!opaque && el instanceof HTMLCanvasElement) {
      ctx.clearRect(0, 0, 1, 1);
      paint();
      opaque = ctx.getImageData(0, 0, 1, 1).data[3] > 250;
    }
    if (opaque) break;
  }
  ctx.clearRect(0, 0, 1, 1);
  for (const paint of layers.reverse()) paint();
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
  return a ? rgbToHex([r, g, b]) : null;
}
