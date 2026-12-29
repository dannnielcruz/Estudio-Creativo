#!/usr/bin/env node
// Servidor MCP (stdio) de Estudio Creativo. Solo para desarrollo; ver docs/mcp.md.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { basename, extname } from "node:path";
import { z } from "zod";
import { startApp } from "./browser.mjs";
import { modules, signatures } from "./catalog.mjs";
import { createSandbox } from "./paths.mjs";

const folders = [];
for (let i = 2; i < process.argv.length; i++) if (process.argv[i] === "--carpeta" && process.argv[i + 1]) folders.push(process.argv[++i]);
if (!folders.length && process.env.ESTUDIO_CARPETA) folders.push(process.env.ESTUDIO_CARPETA);
if (!folders.length) {
  console.error("Indica al menos una carpeta de trabajo: --carpeta <ruta> (o la variable ESTUDIO_CARPETA).");
  process.exit(1);
}
const sandbox = createSandbox(folders);

let starting = null;
const getApp = () =>
  (starting ??= startApp(sandbox).catch((e) => {
    starting = null;
    throw new Error(`No se pudo abrir la app: ${e.message}`);
  }));

const server = new McpServer(
  { name: "estudio-creativo", version: "0.1.0" },
  {
    instructions: `Maneja Estudio Creativo (app de diseño) en un navegador sin ventana. Solo lee y escribe en: ${sandbox.roots.join(", ")}. Las rutas relativas parten de la primera. Flujo: nuevo_proyecto o abrir_proyecto, editar, mirar con capturar, guardar_proyecto y exportar. Los cambios no se guardan solos en disco. Para lo que no tenga herramienta propia: buscar_comandos/ejecutar_comando, funciones_del_modelo/aplicar_funcion y, para diálogos, interactuar.`,
  },
);

// Una sola app: las llamadas van en fila.
let queue = Promise.resolve();
function tool(name, description, inputSchema, run) {
  server.registerTool(name, { description, inputSchema }, (args) => {
    const job = queue.then(async () => {
      try {
        const app = await getApp();
        const out = (await run(app, args)) ?? {};
        const { archivos, errores } = await app.drain();
        const { avisos, dialogo } = await app.call("status");
        const extra = {};
        if (archivos.length) extra.archivos = archivos;
        if (errores.length) extra.errores = errores;
        if (avisos.length) extra.avisosDeLaApp = avisos;
        if (dialogo) extra.dialogoAbierto = dialogo;
        const { image, ...data } = out;
        const content = [{ type: "text", text: JSON.stringify({ ...data, ...extra }) }];
        if (image) content.push({ type: "image", data: image, mimeType: "image/png" });
        return { content };
      } catch (e) {
        const msg = String(e.message ?? e)
          .replace(/^page\.\w+: (Error: )?/, "")
          .split("\n    at ")[0];
        const late = starting ? await (await starting).drain().catch(() => null) : null;
        return { isError: true, content: [{ type: "text", text: [msg, ...(late?.errores ?? [])].join("\n") }] };
      }
    });
    queue = job.catch(() => {});
    return job;
  });
}

const MODES = z.enum(["foto", "dibujo", "vector", "revelado", "video", "motion", "ui", "marca", "contenido"]);
const obj = z.record(z.string(), z.any());
const center = z.enum(["horizontal", "vertical", "ambos"]).optional();

tool(
  "nuevo_proyecto",
  "Crea un proyecto vacío.",
  {
    nombre: z.string().optional(),
    width: z.number().int().min(1).max(16384),
    height: z.number().int().min(1).max(16384),
    background: z.string().nullable().optional().describe("Color de fondo; null = transparente. Blanco si se omite."),
    modo: MODES.optional(),
  },
  (app, a) => app.call("newProject", a),
);

tool(
  "abrir_proyecto",
  "Abre un .estudio, PSD, SVG o imagen de las carpetas permitidas. No modifica el original.",
  { ruta: z.string() },
  async (app, { ruta }) => {
    await app.setFiles([sandbox.read(ruta)]);
    await app.call("openFromInput");
    return app.call("query", "resumen");
  },
);

tool(
  "guardar_proyecto",
  "Guarda el proyecto como .estudio. Nunca pisa un archivo existente salvo sobrescribir=true (pídelo solo si el usuario lo pidió).",
  {
    ruta: z.string(),
    sobrescribir: z.boolean().optional(),
  },
  async (app, { ruta, sobrescribir }) => {
    const path = sandbox.write(extname(ruta) === ".estudio" ? ruta : `${ruta}.estudio`, sobrescribir);
    const info = await app.downloadTo(path, sobrescribir, () => app.call("saveProjectAs", basename(path)));
    return { guardado: path, ...info };
  },
);

tool(
  "consultar",
  "Lee el estado. resumen: proyecto, modo, capas (de abajo arriba), mesas, selección e historial. capa: todos los campos de una. video, motion, ui, contenido, marca: datos de ese modo. documento: todo.",
  {
    que: z.enum(["resumen", "capa", "video", "motion", "ui", "contenido", "marca", "documento"]).default("resumen"),
    id: z.string().optional(),
  },
  async (app, { que, id }) => ({ [que]: await app.call("query", que, id) }),
);

tool(
  "crear_capa",
  "Crea una capa. props según el tipo, en px del lienzo (o de la mesa si se indica): texto {text,x,y,fontSize,color,bold,align,fontFamily,boxWidth,name}; rectangulo/elipse/linea {x,y,width,height,fill,stroke,strokeWidth,radius,name}; imagen {x,y,width,height} + archivo; svg {svg} o archivo; pintura; ajuste {adjustments:{exposure,contrast,…}}.",
  {
    tipo: z.enum(["texto", "rectangulo", "elipse", "linea", "imagen", "svg", "pintura", "ajuste"]),
    props: obj.optional(),
    archivo: z.string().optional().describe("Ruta de la imagen o SVG"),
    mesa: z.string().optional(),
    centrar: center,
  },
  async (app, { archivo, ...a }) => {
    if (archivo) await app.setFiles([sandbox.read(archivo)]);
    else if (a.tipo === "imagen") throw new Error("Para una capa de imagen indica «archivo».");
    return app.call("createLayer", a);
  },
);

tool(
  "editar_capa",
  "Cambia, centra, selecciona, duplica, elimina o reordena capas. cambios usa los campos que muestra consultar capa (text, color, fill, x, y, width, fontSize, opacity, visible, fx…).",
  {
    ids: z.array(z.string()).min(1),
    cambios: obj.optional(),
    centrar: center,
    accion: z.enum(["seleccionar", "duplicar", "eliminar", "subir", "bajar"]).optional(),
  },
  (app, a) => app.call("editLayers", a),
);

tool("cambiar_modo", "Cambia de modo sin cerrar el proyecto.", { modo: MODES }, (app, { modo }) => app.call("setMode", modo));

tool(
  "buscar_comandos",
  "Busca entre los comandos de la app (los del buscador ⌘K) por lo que quieres lograr.",
  {
    texto: z.string().default(""),
    limite: z.number().int().min(1).max(200).default(12),
  },
  (app, { texto, limite }) => app.call("findCommands", texto, limite),
);

tool(
  "ejecutar_comando",
  "Ejecuta un comando de la app por id o título exacto. Si abre un diálogo, complétalo con interactuar; si exporta, el archivo queda en la carpeta salidas/.",
  {
    comando: z.string(),
  },
  (app, { comando }) => app.call("runCommand", comando),
);

tool(
  "historial",
  "Deshacer, rehacer o ir a un paso del historial.",
  { accion: z.enum(["deshacer", "rehacer", "ir"]), posicion: z.number().int().optional() },
  (app, a) => app.call("history", a),
);

tool(
  "funciones_del_modelo",
  `Muestra las firmas de las funciones de edición del modelo, para usarlas con aplicar_funcion. area = módulo o parte del nombre. Módulos: ${modules().join(", ")}.`,
  {
    area: z.string().min(2),
  },
  async (_app, { area }) => ({ funciones: signatures(area).slice(0, 150) }),
);

tool(
  "aplicar_funcion",
  `Aplica una función del modelo al proyecto (queda en el historial y se valida). destino = lo que recibe como primer argumento, que se pasa solo: "documento" (doc), "ui" (UiData), "video" (VideoProject) o "ninguno" (consulta o constructor; no cambia nada). args = los demás. Dentro de args: {"$fn":"newTitleClip","args":[0,4]} llama a un constructor, {"$capa":"id"} es esa capa, {"$doc":true} el documento. Ejemplos: resizeToFormats(documento, mesaId, ["ig-story"]); withAnim/setPropValue (documento, Motion); addScreen (ui); splitClip (video, clipId, t); setBrandPalette (documento).`,
  {
    funcion: z.string(),
    destino: z.enum(["documento", "ui", "video", "ninguno"]),
    args: z.array(z.any()).default([]),
    etiqueta: z.string().optional(),
  },
  (app, { funcion, destino, args, etiqueta }) => app.call("applyFn", funcion, args, destino, etiqueta),
);

tool(
  "importar_medios",
  "Importa video, audio o imágenes al modo Video (y los pone en la línea de tiempo).",
  {
    archivos: z.array(z.string()).min(1),
    enLineaDeTiempo: z.boolean().optional(),
    en: z.number().min(0).optional().describe("Segundo donde colocarlos"),
  },
  async (app, { archivos, ...a }) => {
    await app.setFiles(archivos.map((f) => sandbox.read(f)));
    return { video: await app.call("importFromInput", a) };
  },
);

tool(
  "capturar",
  "Devuelve una imagen: pantalla (la interfaz como se ve), lienzo (el proyecto renderizado) o una mesa.",
  {
    que: z.enum(["pantalla", "lienzo", "mesa"]).default("lienzo"),
    mesa: z.string().optional(),
    max: z.number().int().min(200).max(2000).default(1200),
  },
  async (app, { que, mesa, max }) => {
    if (que === "pantalla") {
      await app.page.waitForTimeout(250);
      return { image: (await app.page.screenshot({ scale: "css" })).toString("base64"), pantalla: app.page.viewportSize() };
    }
    if (que === "mesa" && !mesa) throw new Error("Indica el id de la mesa.");
    return { image: await app.call("preview", que === "mesa" ? mesa : undefined, max) };
  },
);

const EXT = {
  video: "mp4",
  "animacion-mp4": "mp4",
  "animacion-webm": "webm",
  lottie: "json",
  "pantalla-png": "png",
  "pantalla-svg": "svg",
  sitio: "zip",
  tiff: "tif",
};
tool(
  "exportar",
  "Exporta a un archivo con los exportadores de la app. png/jpg/webp: lienzo o una mesa. video: la línea de tiempo (puede salir WebM). animacion-*, gif, apng, lottie: Motion. pantalla-png/svg, html, sitio: UI/Web.",
  {
    formato: z.enum([
      "png",
      "jpg",
      "webp",
      "pdf",
      "tiff",
      "video",
      "animacion-mp4",
      "animacion-webm",
      "gif",
      "apng",
      "lottie",
      "pantalla-png",
      "pantalla-svg",
      "html",
      "sitio",
    ]),
    ruta: z.string(),
    mesa: z.string().optional(),
    pantalla: z.string().optional(),
    escala: z.number().min(0.1).max(4).optional(),
    calidad: z.number().min(1).max(100).optional(),
    sobrescribir: z.boolean().optional(),
  },
  async (app, { ruta, sobrescribir, ...a }) => {
    const ext = EXT[a.formato] ?? a.formato;
    const path = sandbox.write(extname(ruta) ? ruta : `${ruta}.${ext}`, sobrescribir);
    const info = await app.downloadTo(path, sobrescribir, () => app.call("exportAs", { ...a, nombre: basename(path) }));
    return { exportado: path, ...info };
  },
);

tool(
  "interactuar",
  "Usa la interfaz como una persona, para diálogos y funciones sin herramienta. Mira antes con capturar pantalla. objetivo: {texto} | {rol,nombre} | {selector} | {x,y}.",
  {
    accion: z.enum(["clic", "doble_clic", "clic_derecho", "escribir", "tecla", "arrastrar", "elegir_opcion"]),
    objetivo: z
      .object({
        texto: z.string().optional(),
        rol: z.string().optional(),
        nombre: z.string().optional(),
        selector: z.string().optional(),
        x: z.number().optional(),
        y: z.number().optional(),
      })
      .optional(),
    hasta: z.object({ x: z.number(), y: z.number() }).optional(),
    valor: z.string().optional().describe("Texto a escribir, tecla (p. ej. Control+J, Escape) u opción"),
    archivo: z.string().optional().describe("Si el clic abre un selector de archivos, el archivo que se elige"),
  },
  async (app, { accion, objetivo: t, hasta, valor, archivo }) => {
    const { page } = app;
    if (accion === "tecla") {
      await page.keyboard.press(valor ?? "");
      return {};
    }
    const at = t?.x !== undefined && t?.y !== undefined ? { x: t.x, y: t.y } : null;
    const loc = t?.selector
      ? page.locator(t.selector)
      : t?.rol
        ? page.getByRole(t.rol, t.nombre ? { name: t.nombre } : {})
        : t?.texto
          ? page.getByText(t.texto)
          : null;
    if (!at && !loc && accion !== "escribir") throw new Error("Indica un objetivo.");
    const el = loc?.filter({ visible: true }).first();
    if (accion === "escribir") {
      if (el) await el.fill(valor ?? "", { timeout: 5000 });
      else {
        if (at) await page.mouse.click(at.x, at.y);
        await page.keyboard.type(valor ?? "");
      }
      return {};
    }
    if (accion === "elegir_opcion") {
      await el.selectOption(valor ?? "", { timeout: 5000 });
      return {};
    }
    if (accion === "arrastrar") {
      if (!hasta) throw new Error("Indica «hasta».");
      const from = at ?? (await el.boundingBox().then((b) => b && { x: b.x + b.width / 2, y: b.y + b.height / 2 }));
      if (!from) throw new Error("No encuentro el objetivo.");
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(hasta.x, hasta.y, { steps: 12 });
      await page.mouse.up();
      return {};
    }
    const opts = { button: accion === "clic_derecho" ? "right" : "left", clickCount: accion === "doble_clic" ? 2 : 1 };
    const click = () => (at ? page.mouse.click(at.x, at.y, opts) : el.click({ ...opts, timeout: 5000 }));
    if (archivo) await app.chooseFile(sandbox.read(archivo), click);
    else await click();
    await page.waitForTimeout(150);
    return {};
  },
);

await server.connect(new StdioServerTransport());
const stop = async () => {
  if (starting) await (await starting).close().catch(() => {});
  process.exit(0);
};
process.stdin.on("close", stop);
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
