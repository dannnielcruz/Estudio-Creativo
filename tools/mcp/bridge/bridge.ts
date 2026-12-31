// Puente entre el servidor MCP y la app que corre en el navegador sin ventana. Vive fuera de `apps/` y nada
// de la app lo importa: el servidor de desarrollo lo sirve solo cuando el MCP lo pide, así que no existe en
// la compilación de producción ni en la app instalada. No tiene lógica de edición propia: llama a las
// acciones de la app y a las funciones de @estudio/document.
import * as D from "@estudio/document";
import { useApp, selectedLayerIds } from "../../../apps/desktop/src/store";
import { ensureAssets, createCanvas, exportBitmap, layerBounds } from "../../../apps/desktop/src/render";
import { materializeSources } from "../../../apps/desktop/src/raster";
import { buildProjectFile } from "../../../apps/desktop/src/project";
import { saveFile } from "../../../apps/desktop/src/platform";
import { proofCanvas } from "../../../apps/desktop/src/colorMode";
import { WORKSPACES, type WorkspaceId } from "../../../apps/desktop/src/workspaces";
import "../../../apps/desktop/src/search/commands";
import { allCommands } from "../../../apps/desktop/src/search/registry";
import { search } from "../../../apps/desktop/src/search/engine";
import { execute } from "../../../apps/desktop/src/search/Palette";
import { goSpace } from "../../../apps/desktop/src/search/commands/general";
import { appActions } from "../../../apps/desktop/src/search/appActions";
import { importSvgFile } from "../../../apps/desktop/src/vectorActions";
import { importFiles } from "../../../apps/desktop/src/video/videoStore";
import { exportVideo } from "../../../apps/desktop/src/video/export";
import { exportMotion } from "../../../apps/desktop/src/motion/motionExport";
import { rasterizeArtboard } from "../../../apps/desktop/src/content/artboardRender";
import { ensureUi, exportFrame, exportHtml } from "../../../apps/desktop/src/uiActions";

type Json = Record<string, any>;
const app = () => useApp.getState();
const need = () => {
  const d = app().doc;
  if (!d) throw new Error("No hay ningún proyecto abierto. Usa nuevo_proyecto o abrir_proyecto.");
  return d;
};
const editable = () => {
  const d = need();
  if (app().readOnly) throw new Error(app().readOnly!.message);
  return d;
};
const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)));

/** Quita los datos binarios y recorta textos enormes para que las respuestas sean legibles. */
function clean(v: unknown): any {
  return JSON.parse(
    JSON.stringify(v ?? null, (_k, x) => {
      if (typeof x === "string" && x.startsWith("data:")) return `<datos ${Math.round(x.length / 1365)} kB>`;
      if (ArrayBuffer.isView(x)) return "<binario>";
      return x;
    }),
  );
}

const box = (l: D.Layer) => {
  const b = layerBounds(l);
  return { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) };
};

function layerInfo(l: D.Layer) {
  const o: Json = { id: l.id, tipo: l.kind, nombre: l.name, caja: box(l) };
  if (!l.visible) o.visible = false;
  if (l.locked) o.bloqueada = true;
  if (l.opacity !== 1) o.opacity = l.opacity;
  if (l.blendMode !== "normal") o.blendMode = l.blendMode;
  if (l.groupId) o.groupId = l.groupId;
  if (l.kind === "text") Object.assign(o, { text: l.text, fontSize: l.fontSize, color: l.color, fontFamily: l.fontFamily });
  if (l.kind === "shape") Object.assign(o, { shape: l.shape, fill: l.fill, stroke: l.stroke });
  if (l.kind === "path") Object.assign(o, { fill: l.fill, stroke: l.stroke });
  if (l.kind === "raster" && l.adjustments) o.conRevelado = true;
  return o;
}

// ---------- Consultas ----------

function query(what: string, id?: string): unknown {
  const s = app();
  if (what === "resumen" && !s.doc) return { pantalla: "inicio", recientes: s.recents.map((r) => r.name) };
  const d = need();
  switch (what) {
    case "resumen":
      return {
        proyecto: { id: d.id, nombre: d.name, width: d.width, height: d.height, background: d.background, colorMode: d.colorMode ?? "rgb" },
        modo: s.workspace,
        soloLectura: s.readOnly?.message,
        capaActiva: s.activeLayerId,
        capasElegidas: selectedLayerIds(s),
        seleccion: s.selection,
        capas: d.layers.map(layerInfo),
        mesas: d.artboards,
        historial: { posicion: s.histIndex, pasos: s.histLabels },
      };
    case "capa": {
      const l = D.getLayer(d, id ?? s.activeLayerId);
      if (!l) throw new Error(`No existe la capa «${id}».`);
      return clean({ ...l, caja: box(l) });
    }
    case "video":
      return clean(D.getVideo(d));
    case "motion":
      return clean(D.getMotion(d));
    case "ui":
      return clean(d.ui ?? "El proyecto aún no tiene diseño UI (cambia al modo ui para crearlo).");
    case "contenido":
      return clean({ mesas: d.artboards, ...D.contentOf(d) });
    case "marca":
      return clean(D.brandOf(d));
    case "documento":
      return clean(d);
    default:
      throw new Error(`Consulta desconocida: ${what}`);
  }
}

// ---------- Cambios validados ----------

function diffPaths(a: any, b: any, path = "", out: string[] = []): string[] {
  if (out.length >= 8 || a === b) return out;
  if (a && b && typeof a === "object" && typeof b === "object") {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (k === "assets") continue;
      diffPaths(a[k], b[k], path ? `${path}.${k}` : k, out);
    }
  } else out.push(path);
  return out;
}

/**
 * Antes de registrar un cambio se guarda y se vuelve a abrir en memoria con el validador de la app: así un
 * dato inválido nunca llega al proyecto y lo que se guarde se abrirá igual.
 */
async function commitChecked(label: string, next: D.StudioDocument): Promise<string[]> {
  await materializeSources(next);
  const reopened = (await D.openProject((await D.writeProjectPackage(next)).bytes)).doc;
  const before = JSON.parse(JSON.stringify(next));
  const lost = diffPaths(before, JSON.parse(JSON.stringify(reopened)));
  app().commit(label, () => (lost.length ? reopened : next));
  await ensureAssets(app().doc!);
  return lost.length ? [`El validador ajustó o descartó estos campos: ${lost.join(", ")}`] : [];
}

const resolveArg = (a: any): any => {
  if (Array.isArray(a)) return a.map(resolveArg);
  if (!a || typeof a !== "object") return a;
  if (a.$doc) return need();
  if (a.$ui) return need().ui;
  if (a.$capa) {
    const l = D.getLayer(need(), a.$capa);
    if (!l) throw new Error(`No existe la capa «${a.$capa}».`);
    return l;
  }
  if (a.$fn) return modelFn(a.$fn)(...resolveArg(a.args ?? []));
  return Object.fromEntries(Object.entries(a).map(([k, v]) => [k, resolveArg(v)]));
};
const modelFn = (name: string): ((...a: any[]) => any) => {
  const f = (D as Json)[name];
  if (typeof f !== "function") throw new Error(`No existe la función «${name}» en @estudio/document. Usa funciones_del_modelo.`);
  return f;
};

const isDoc = (x: any) => !!x?.layers && !!x?.assets;
const isUi = (x: any) => !!x?.nodes && !!x?.pages;
const isVideo = (x: any) => !!x?.tracks && !!x?.media;

async function applyFn(name: string, args: unknown[], target: "documento" | "ui" | "video" | "ninguno", label?: string) {
  const fn = modelFn(name);
  if (target === "ninguno") return { resultado: clean(fn(...resolveArg(args))) };
  editable();
  if (target === "ui") ensureUi();
  const doc = need();
  const slice = target === "ui" ? doc.ui : target === "video" ? D.getVideo(doc) : doc;
  const out = fn(slice, ...resolveArg(args));
  if (out === null || out === undefined) throw new Error(`«${name}» no se pudo aplicar con esos argumentos (devolvió vacío).`);
  const check = target === "ui" ? isUi : target === "video" ? isVideo : isDoc;
  const key = target === "documento" ? "doc" : target;
  let changed: any = null,
    rest: any;
  if (check(out)) changed = out;
  else if (check(out[key])) ({ [key]: changed, ...rest } = out);
  else throw new Error(`«${name}» no devuelve un ${target}. Si es una consulta o un constructor, usa destino "ninguno".`);
  const next = target === "documento" ? changed : target === "ui" ? { ...doc, ui: changed } : D.updateVideo(doc, () => changed);
  if (next === doc) return { aviso: "La función no cambió nada.", resultado: clean(rest) };
  const avisos = await commitChecked(label ?? name, next);
  return { resultado: clean(rest), avisos };
}

// ---------- Capas ----------

function mesa(id: string) {
  const a = need().artboards.find((x) => x.id === id);
  if (!a) throw new Error(`No existe la mesa «${id}».`);
  return a;
}

function centerPatch(l: D.Layer, how: string, area: { x: number; y: number; width: number; height: number }) {
  const b = layerBounds(l);
  const patch: Json = {};
  if (how === "horizontal" || how === "ambos") patch.x = Math.round(l.x + area.x + (area.width - b.width) / 2 - b.x);
  if (how === "vertical" || how === "ambos") patch.y = Math.round(l.y + area.y + (area.height - b.height) / 2 - b.y);
  return patch;
}

const areaOf = (l: D.Layer, mesaId?: string) => {
  const d = need();
  if (mesaId) return mesa(mesaId);
  const b = layerBounds(l);
  const cx = b.x + b.width / 2,
    cy = b.y + b.height / 2;
  return (
    d.artboards.find((a) => cx >= a.x && cx <= a.x + a.width && cy >= a.y && cy <= a.y + a.height) ?? {
      x: 0,
      y: 0,
      width: d.width,
      height: d.height,
    }
  );
};

async function createLayer(o: { tipo: string; props?: Json; mesa?: string; centrar?: string; archivo?: boolean }) {
  editable();
  const props: Json = { ...(o.props ?? {}) };
  const origin = o.mesa ? mesa(o.mesa) : { x: 0, y: 0 };
  const x = (props.x ?? 0) + origin.x,
    y = (props.y ?? 0) + origin.y;
  const before = new Set(need().layers.map((l) => l.id));
  const avisos: string[] = [];
  if (o.tipo === "imagen" || o.tipo === "svg") {
    const file = takeFiles()[0] ?? new File([String(props.svg ?? "")], "dibujo.svg", { type: "image/svg+xml" });
    if (o.tipo === "svg" || /\.svg$/i.test(file.name)) await importSvgFile(file);
    else await app().importImage(file);
  } else if (o.tipo === "pintura") app().addPaintLayer();
  else {
    let layer: D.Layer;
    if (o.tipo === "texto") layer = D.newTextLayer({ ...props, x, y } as any);
    else if (o.tipo === "rectangulo" || o.tipo === "elipse" || o.tipo === "linea")
      layer = D.newShapeLayer({ ...props, x, y, shape: o.tipo === "elipse" ? "ellipse" : o.tipo === "linea" ? "line" : "rect" } as any);
    else if (o.tipo === "ajuste")
      layer = { ...D.newAdjustLayer(need()), ...props, adjustments: D.makeAdjustments(props.adjustments ?? {}) } as D.Layer;
    else throw new Error(`Tipo de capa desconocido: ${o.tipo}`);
    avisos.push(...(await commitChecked("Nueva capa", D.addLayer(need(), layer, need().layers.at(-1)?.id))));
    app().setActive(layer.id);
  }
  const made = need().layers.filter((l) => !before.has(l.id));
  if (!made.length) throw new Error("No se creó ninguna capa. Revisa los avisos.");
  if (made.length === 1) {
    const l = made[0];
    const patch: Json = {};
    if (o.tipo === "imagen") {
      if (props.x !== undefined || o.mesa) patch.x = x;
      if (props.y !== undefined || o.mesa) patch.y = y;
      for (const k of ["width", "height", "opacity", "name", "rotation"]) if (props[k] !== undefined) patch[k] = props[k];
    }
    if (Object.keys(patch).length) avisos.push(...(await commitChecked("Colocar capa", D.updateLayer(need(), l.id, patch))));
    if (o.centrar) {
      const cur = D.getLayer(need(), l.id)!;
      const area = o.mesa ? mesa(o.mesa) : { x: 0, y: 0, width: need().width, height: need().height };
      avisos.push(...(await commitChecked("Centrar", D.updateLayer(need(), l.id, centerPatch(cur, o.centrar, area)))));
    }
  }
  return {
    capas: need()
      .layers.filter((l) => !before.has(l.id))
      .map(layerInfo),
    avisos,
  };
}

async function editLayers(o: { ids: string[]; cambios?: Json; accion?: string; centrar?: string }) {
  editable();
  const ids = o.ids;
  for (const id of ids) if (!D.getLayer(need(), id)) throw new Error(`No existe la capa «${id}».`);
  const avisos: string[] = [];
  if (o.cambios) {
    const { id: _id, kind: _kind, ...patch } = o.cambios;
    for (const id of ids) {
      const l = D.getLayer(need(), id)!;
      const unknown = Object.keys(patch).filter((k) => !(k in l) && !KNOWN_KEYS.has(k));
      if (unknown.length)
        throw new Error(`La capa de tipo ${l.kind} no tiene: ${unknown.join(", ")}. Campos actuales: ${Object.keys(l).join(", ")}.`);
    }
    avisos.push(
      ...(await commitChecked(
        "Editar capa",
        ids.reduce((d, id) => D.updateLayer(d, id, patch as any), need()),
      )),
    );
  }
  if (o.centrar) {
    const next = ids.reduce((d, id) => {
      const l = D.getLayer(d, id)!;
      return D.updateLayer(d, id, centerPatch(l, o.centrar!, areaOf(l)));
    }, need());
    avisos.push(...(await commitChecked("Centrar", next)));
  }
  if (o.accion === "seleccionar") app().setLayerSel(ids);
  else if (o.accion) {
    for (const id of o.accion === "bajar" ? [...ids].reverse() : ids) {
      app().setActive(id);
      if (o.accion === "eliminar") app().deleteActive();
      else if (o.accion === "duplicar") app().duplicateActive();
      else if (o.accion === "subir") app().moveActive(1);
      else if (o.accion === "bajar") app().moveActive(-1);
    }
  }
  return { capaActiva: app().activeLayerId, capas: need().layers.map(layerInfo), avisos };
}
/** Campos opcionales que una capa puede no tener todavía. */
const KNOWN_KEYS = new Set([
  "groupId",
  "mask",
  "clip",
  "fx",
  "repeater",
  "rotation",
  "adjustments",
  "local",
  "meta",
  "smart",
  "lineHeight",
  "letterSpacing",
  "underline",
  "boxWidth",
  "pathId",
  "pathOffset",
  "styleId",
  "brush",
  "symbol",
]);

// ---------- Archivos ----------

/** El servidor deja los archivos en este campo (sin pasar los bytes por JSON). */
function input(): HTMLInputElement {
  let el = document.getElementById("mcp-archivo") as HTMLInputElement | null;
  if (!el) {
    el = document.createElement("input");
    el.type = "file";
    el.id = "mcp-archivo";
    el.multiple = true;
    el.hidden = true;
    document.body.appendChild(el);
  }
  return el;
}
function takeFiles(): File[] {
  const el = input();
  const files = Array.from(el.files ?? []);
  el.value = "";
  return files;
}

async function openFromInput() {
  const file = takeFiles()[0];
  if (!file) throw new Error("No llegó el archivo.");
  if (/\.estudio$/i.test(file.name)) {
    // openProjectBytes lanza el error con su motivo (dañado, no es un proyecto…).
    await app().openProjectBytes(new Uint8Array(await file.arrayBuffer()));
  } else if (/\.svg$/i.test(file.name)) await importSvgFile(file);
  else await app().openFile(file);
  if (!app().doc) throw new Error("No se pudo abrir el archivo.");
}

async function importFromInput(o: { enLineaDeTiempo?: boolean; en?: number }) {
  editable();
  const files = takeFiles();
  await importFiles(files, { addToTimeline: o.enLineaDeTiempo ?? true, at: o.en });
  return clean(D.getVideo(need()));
}

async function download(blob: Blob, name: string) {
  await saveFile({ blob, defaultName: name, filterName: "Archivo", extensions: [] });
}

async function saveProjectAs(name: string) {
  const doc = need();
  if (app().readOnly) throw new Error(app().readOnly!.message);
  const built = await buildProjectFile(doc);
  await download(built.blob, name);
  return {
    capas: doc.layers.length,
    mesas: doc.artboards.length,
    mediosIncluidos: built.includedMedia,
    mediosNoIncluidos: built.skippedMedia,
  };
}

async function bitmap(mesaId?: string, scale = 1) {
  const d = need();
  await ensureAssets(d);
  const a = mesaId ? mesa(mesaId) : null;
  const c = a ? await rasterizeArtboard(d, a, Math.round(a.width * scale), Math.round(a.height * scale)) : await exportBitmap(d);
  if (d.colorMode === "cmyk") proofCanvas(c);
  if (a || scale === 1) return c;
  const out = createCanvas(Math.round(c.width * scale), Math.round(c.height * scale));
  out.getContext("2d")!.drawImage(c, 0, 0, out.width, out.height);
  return out;
}
const flatten = (c: HTMLCanvasElement) => {
  const out = createCanvas(c.width, c.height);
  const x = out.getContext("2d")!;
  x.fillStyle = "#ffffff";
  x.fillRect(0, 0, c.width, c.height);
  x.drawImage(c, 0, 0);
  return out;
};

async function preview(mesaId: string | undefined, max: number) {
  const c = await bitmap(mesaId);
  const k = Math.min(1, max / Math.max(c.width, c.height));
  const out = createCanvas(Math.max(1, Math.round(c.width * k)), Math.max(1, Math.round(c.height * k)));
  out.getContext("2d")!.drawImage(c, 0, 0, out.width, out.height);
  return out.toDataURL("image/png").split(",")[1];
}

async function exportAs(o: {
  formato: string;
  mesa?: string;
  pantalla?: string;
  escala?: number;
  calidad?: number;
  nombre: string;
  tiempo?: number;
}) {
  const d = need();
  const f = o.formato,
    scale = o.escala ?? 1,
    q = (o.calidad ?? 92) / 100;
  if (f === "png" || f === "jpg" || f === "webp") {
    let c = await bitmap(o.mesa, scale);
    if (f === "jpg") c = flatten(c);
    const type = f === "jpg" ? "image/jpeg" : `image/${f}`;
    const blob = await new Promise<Blob>((res, rej) =>
      c.toBlob((b) => (b ? res(b) : rej(new Error("No se pudo generar la imagen."))), type, q),
    );
    await download(blob, o.nombre);
    return { width: c.width, height: c.height };
  }
  if (f === "pdf" || f === "tiff") {
    if (app().workspace === "ui" && d.ui) throw new Error("PDF y TIFF son para imágenes: cambia a otro modo antes de exportar.");
    appActions().exportAs(f);
    return {};
  }
  if (f === "video") {
    const r = await exportVideo(d, { height: 0, quality: "alta" });
    await download(r.blob, o.nombre);
    return { extension: r.ext, codec: r.codec, nota: r.note };
  }
  if (f === "animacion-mp4" || f === "animacion-webm" || f === "gif" || f === "apng" || f === "lottie") {
    const kind = f.replace("animacion-", "") as "mp4" | "webm" | "gif" | "apng" | "lottie";
    const r = await exportMotion(kind, d, D.activeComp(D.getMotion(d)), { scale, onProgress: () => {} });
    await download(r.blob, o.nombre);
    return { extension: r.ext, avisos: r.warnings };
  }
  if (f === "pantalla-png" || f === "pantalla-svg" || f === "html" || f === "sitio") {
    if (!d.ui) throw new Error("El proyecto no tiene diseño UI.");
    const id = o.pantalla ?? d.ui.pages[0].roots[0];
    if (f !== "sitio" && !d.ui.nodes[id]) throw new Error(`No existe la pantalla «${id}».`);
    if (f === "html" || f === "sitio") await exportHtml(id, f === "html" ? "pantalla" : "sitio");
    else if (!(await exportFrame(id, f === "pantalla-svg" ? "svg" : "png", scale))) throw new Error("No se pudo exportar la pantalla.");
    return {};
  }
  throw new Error(`Formato desconocido: ${f}`);
}

// ---------- Modos y comandos ----------

function setMode(id: string) {
  if (!WORKSPACES.some((w) => w.id === id))
    throw new Error(`Modo desconocido: ${id}. Opciones: ${WORKSPACES.map((w) => w.id).join(", ")}.`);
  goSpace(id as WorkspaceId);
  return { modo: app().workspace };
}

const commandInfo = (c: ReturnType<typeof allCommands>[number]) => ({
  id: c.id,
  titulo: c.title,
  ayuda: c.hint,
  grupo: c.group,
  modo: c.space,
});

function findCommands(text: string, limit: number) {
  const cmds = allCommands();
  if (!text.trim()) return { total: cmds.length, comandos: cmds.slice(0, limit).map((c) => `${c.id}: ${c.title}`) };
  return { comandos: search(text, cmds, { limit }).map((h) => commandInfo(h.cmd)) };
}

async function runCommand(name: string) {
  const cmds = allCommands();
  const low = name.trim().toLowerCase();
  const cmd = cmds.find((c) => c.id === name) ?? cmds.find((c) => c.title.toLowerCase().replace(/…$/, "") === low.replace(/…$/, ""));
  if (!cmd) {
    const near = search(name, cmds, { limit: 6 }).map((h) => `${h.cmd.id} («${h.cmd.title}»)`);
    throw new Error(`No existe el comando «${name}». ${near.length ? `Parecidos: ${near.join("; ")}.` : "Usa buscar_comandos."}`);
  }
  if (cmd.id === "video.grabar-pantalla") throw new Error("Grabar la pantalla solo lo puede iniciar una persona desde la app.");
  if (cmd.needsDoc && !app().doc) throw new Error(`«${cmd.title}» necesita un proyecto abierto.`);
  execute(cmd);
  await frame();
  await frame();
  return { ejecutado: commandInfo(cmd), modo: app().workspace };
}

async function history(o: { accion: string; posicion?: number }) {
  need();
  const s = app();
  if (o.accion === "deshacer") s.undo();
  else if (o.accion === "rehacer") s.redo();
  else if (o.accion === "ir") {
    if (o.posicion === undefined || o.posicion < 0 || o.posicion >= s.histLabels.length)
      throw new Error("Posición de historial fuera de rango.");
    s.jumpHistory(o.posicion);
  }
  await ensureAssets(app().doc!);
  return { posicion: app().histIndex, pasos: app().histLabels };
}

function newProject(o: { nombre?: string; width: number; height: number; background?: string | null; modo?: string }) {
  app().newProject(
    { name: o.nombre ?? "Sin título", width: o.width, height: o.height, background: o.background === undefined ? "#ffffff" : o.background },
    (o.modo ?? "foto") as WorkspaceId,
  );
  return query("resumen");
}

/** Avisos visibles y diálogo abierto, para que quien maneja la app sepa qué pasó. */
function status() {
  const dialog = [...document.querySelectorAll<HTMLElement>('[role="dialog"], [aria-modal="true"]')].find((e) => e.getClientRects().length);
  return {
    avisos: app().toasts.map((t) => (t.kind === "error" ? `Error: ${t.text}` : t.text)),
    dialogo: dialog ? (dialog.getAttribute("aria-label") ?? dialog.querySelector("h2,h3")?.textContent ?? "abierto") : undefined,
  };
}

const api = {
  query,
  applyFn,
  createLayer,
  editLayers,
  openFromInput,
  importFromInput,
  saveProjectAs,
  preview,
  exportAs,
  setMode,
  findCommands,
  runCommand,
  history,
  newProject,
  status,
  input: () => void input(),
  ready: () => !!useApp,
};
export type Bridge = typeof api;
(window as unknown as { __mcp: Bridge }).__mcp = api;
