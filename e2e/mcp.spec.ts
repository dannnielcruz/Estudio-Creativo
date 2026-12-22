// El servidor MCP (tools/mcp) de punta a punta: un post con tres versiones, exportadas y guardadas en un
// .estudio que se vuelve a abrir igual; y una pasada por los demás modos.
import { expect, test } from "@playwright/test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

test.describe.configure({ mode: "serial" });
test.setTimeout(240_000);

let client: Client;
let dir: string;

test.beforeAll(async () => {
  dir = path.resolve("test-results", "mcp-carpeta");
  client = new Client({ name: "e2e", version: "1" });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ["tools/mcp/src/server.mjs", "--carpeta", dir],
      env: process.env as Record<string, string>,
    }),
  );
});
test.afterAll(async () => {
  await client?.close();
});

async function raw(name: string, args: Record<string, unknown> = {}) {
  const r = (await client.callTool({ name, arguments: args }, undefined, { timeout: 180_000 })) as {
    isError?: boolean;
    content: { type: string; text?: string; data?: string }[];
  };
  return {
    error: !!r.isError,
    text: r.content.find((c) => c.type === "text")?.text ?? "",
    image: r.content.find((c) => c.type === "image")?.data,
  };
}
async function call(name: string, args: Record<string, unknown> = {}) {
  const r = await raw(name, args);
  expect(r.error, `${name}: ${r.text}`).toBe(false);
  return { ...JSON.parse(r.text), image: r.image };
}
const png = (file: string) => {
  const b = readFileSync(file);
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20), bytes: b };
};

test("un post, tres versiones, exportadas y guardadas; al reabrir es igual", async () => {
  await call("nuevo_proyecto", { nombre: "Post café", width: 1080, height: 1080, modo: "contenido" });
  const made = await call("aplicar_funcion", {
    funcion: "addTemplateArtboard",
    destino: "documento",
    args: [
      {
        formatId: "ig-square",
        templateId: "anuncio",
        texts: { title: "Café de temporada", subtitle: "Canela y piloncillo, solo en diciembre.", cta: "Pruébalo" },
      },
    ],
  });
  const base = made.resultado.artboard.id as string;
  await call("aplicar_funcion", { funcion: "duplicateArtboard", destino: "documento", args: [base] });
  await call("aplicar_funcion", { funcion: "duplicateArtboard", destino: "documento", args: [base] });
  let state = (await call("consultar")).resumen;
  expect(state.mesas).toHaveLength(3);

  const versions = [
    ["Café de\ntemporada", "#17151f"],
    ["Hoy invita\nla canela", "#5b2a1e"],
    ["Diciembre\nsabe así", "#0f3d3e"],
  ];
  for (const [i, mesa] of state.mesas.entries()) {
    const inside = state.capas.filter((c: any) => c.caja.x >= mesa.x - 500 && c.caja.x < mesa.x + mesa.width);
    const bg = inside.find((c: any) => c.nombre === "Fondo" && c.caja.x === mesa.x);
    const title = inside.find((c: any) => c.tipo === "text" && c.text.replace(/\n/g, " ") === "Café de temporada");
    await call("editar_capa", { ids: [bg.id], cambios: { fill: versions[i][1] } });
    await call("editar_capa", { ids: [title.id], cambios: { text: versions[i][0] } });
  }
  // Una capa creada a mano dentro de una mesa.
  const sello = await call("crear_capa", {
    tipo: "texto",
    mesa: base,
    centrar: "horizontal",
    props: { text: "Edición limitada", y: 80, fontSize: 40, color: "#ffffff" },
  });
  const box = sello.capas[0].caja;
  expect(Math.abs(box.x + box.width / 2 - 540)).toBeLessThanOrEqual(2);
  await call("historial", { accion: "deshacer" });
  await call("historial", { accion: "rehacer" });

  state = (await call("consultar")).resumen;
  const images: Buffer[] = [];
  for (const [i, mesa] of state.mesas.entries()) {
    const out = await call("exportar", { formato: "png", mesa: mesa.id, ruta: `version-${i + 1}.png` });
    const img = png(out.exportado);
    expect([img.width, img.height]).toEqual([1080, 1080]);
    images.push(img.bytes);
  }
  expect(images[0].equals(images[1])).toBe(false);
  expect(images[1].equals(images[2])).toBe(false);

  const before = (await call("consultar", { que: "documento" })).documento;
  const saved = await call("guardar_proyecto", { ruta: "post-cafe.estudio" });
  const bytes = readFileSync(saved.guardado);

  const again = await raw("guardar_proyecto", { ruta: "post-cafe.estudio" });
  expect(again.error).toBe(true);
  expect(again.text).toContain("ya existe");
  const outside = await raw("guardar_proyecto", { ruta: "../fuera.estudio" });
  expect(outside.text).toContain("fuera de las carpetas permitidas");
  expect(existsSync(path.join(dir, "..", "fuera.estudio"))).toBe(false);

  await call("nuevo_proyecto", { width: 200, height: 200 });
  await call("abrir_proyecto", { ruta: "post-cafe.estudio" });
  const after = (await call("consultar", { que: "documento" })).documento;
  expect(after).toEqual(before);
  expect(readFileSync(saved.guardado).equals(bytes)).toBe(true);
});

test("errores claros, comandos, modos y capturas", async () => {
  expect((await raw("editar_capa", { ids: ["nada"], cambios: { x: 1 } })).text).toContain("No existe la capa");
  expect((await raw("ejecutar_comando", { comando: "exportar png ya" })).text).toContain("Parecidos");
  expect((await raw("aplicar_funcion", { funcion: "borrarTodo", destino: "documento" })).text).toContain("No existe la función");
  const run = await call("ejecutar_comando", { comando: "Exportar como PNG" });
  let files: string[] = run.archivos ?? [];
  await expect.poll(async () => (files.length ? files : (files = (await call("consultar")).archivos ?? [])).length).toBeGreaterThan(0);
  expect(path.basename(files[0])).toMatch(/^Post café.*\.png$/);
  expect((await call("cambiar_modo", { modo: "revelado" })).modo).toBe("revelado");
  expect((await call("capturar", { que: "pantalla" })).image.length).toBeGreaterThan(10_000);
  expect((await call("capturar", { que: "lienzo", max: 400 })).image.length).toBeGreaterThan(1_000);
  await call("interactuar", { accion: "tecla", valor: "Control+k" });
  await call("interactuar", { accion: "escribir", objetivo: { selector: "[data-testid=palette-input]" }, valor: "modo oscuro" });
  await call("interactuar", { accion: "tecla", valor: "Escape" });
});

test("Motion, UI/Web, Marca y Video", async () => {
  await call("nuevo_proyecto", { nombre: "Otros modos", width: 640, height: 360, modo: "motion" });
  const shape = (await call("crear_capa", { tipo: "rectangulo", props: { x: 40, y: 40, width: 120, height: 120, fill: "#e5484d" } }))
    .capas[0];
  await call("aplicar_funcion", { funcion: "toggleAnimated", destino: "documento", args: [null, shape.id, "x", 0] });
  await call("aplicar_funcion", { funcion: "setPropValue", destino: "documento", args: [null, shape.id, "x", 400, 1] });
  const comp = (await call("consultar", { que: "motion" })).motion.comps[0];
  expect(comp.anims[shape.id].tracks.x).toHaveLength(2);
  await call("aplicar_funcion", { funcion: "updateComposition", destino: "documento", args: [comp.id, { duration: 1, fps: 12 }] });
  const gif = await call("exportar", { formato: "gif", ruta: "anim.gif", escala: 0.5 });
  expect(readFileSync(gif.exportado).subarray(0, 3).toString()).toBe("GIF");

  await call("cambiar_modo", { modo: "marca" });
  await call("aplicar_funcion", { funcion: "setBrandPalette", destino: "documento", args: [["#112233", "#ff8800"]] });
  expect((await call("consultar", { que: "marca" })).marca.colors.map((c: any) => c.value)).toContain("#ff8800");

  await call("cambiar_modo", { modo: "ui" });
  const ui = (await call("consultar", { que: "ui" })).ui;
  await call("aplicar_funcion", { funcion: "addScreen", destino: "ui", args: [ui.pages[0].id, { name: "Inicio", w: 390, h: 844 }] });
  const html = await call("exportar", { formato: "sitio", ruta: "sitio.zip" });
  expect(statSync(html.exportado).size).toBeGreaterThan(100);

  await call("cambiar_modo", { modo: "video" });
  const still = await call("exportar", { formato: "png", ruta: "cuadro.png" });
  const video = await call("importar_medios", { archivos: [still.exportado] });
  expect(video.video.tracks.flatMap((t: any) => t.clips)).toHaveLength(1);
  const out = await call("exportar", { formato: "video", ruta: "clip.bin" });
  expect(statSync(out.exportado).size).toBeGreaterThan(1_000);
});
