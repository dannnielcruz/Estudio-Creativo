import { copyFileSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { addRectLayer, boot, createFromHome } from "./helpers";
import { syntheticCmykIcc } from "./synthetic-icc";
import { addNode, createUiData, newUiNode } from "../packages/document/src/ui/model";
import { connect, path, tone } from "./copia-helpers";

test("sacar una copia, proponer desde el paquete y aplicar en la app", async ({ page }, info) => {
  test.skip(process.platform !== "linux", "El paquete de copia es para Linux.");
  test.setTimeout(240_000);
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  await addRectLayer(page);
  const layers = () =>
    page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers.map((l: any) => ({ id: l.id, name: l.name })));
  const [first] = await layers();
  const open = async () => {
    await page.keyboard.press("Control+k");
    await page.keyboard.type("propuestas de agentes");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("proposal-dialog")).toBeVisible();
  };
  const dialog = page.getByTestId("proposal-dialog");

  // La persona: ve qué va a salir y solo entonces se genera la copia.
  await open();
  await dialog.getByRole("button", { name: "Sacar una copia para un agente…" }).click();
  await expect(page.getByTestId("agent-copy")).toContainText("Proyecto «");
  await expect(page.getByTestId("agent-copy")).toContainText("la nube de Meta");
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Guardar copia" }).click();
  const folder = info.outputPath("copias");
  mkdirSync(folder, { recursive: true });
  await (await download).saveAs(join(folder, "copia.estudio"));

  const { client, call } = await connect(info, folder);

  expect((await call("project_open", { file: "../copia.estudio" })).error).toBe(true);
  const summary = await call("project_open", { file: "copia.estudio" });
  expect(summary.json.layers.map((l: any) => l.name)).toContain(first.name);
  const commands = [
    { type: "layer.rename", layerId: first.id, name: "Fondo" },
    { type: "layer.addText", text: "Hola", x: 10, y: 10 },
  ];
  const preview = await call("project_preview", { commands });
  expect(preview.content[0].type).toBe("image");
  expect((await call("project_preview", { commands: [{ type: "layer.rename", layerId: "no-existe", name: "x" }] })).error).toBe(true);
  const made = await call("project_propose", { commands, name: "../sky" });
  expect(made.json).toMatchObject({ file: "sky.estudio-propuesta" });
  const key = (await call("project_signing_key")).json.publicKey;

  // La copia de trabajo: el agente borra, cambia, guarda y exporta; el archivo abierto queda idéntico byte a byte.
  const original = readFileSync(join(folder, "copia.estudio"));
  const work = await call("project_apply", {
    commands: [
      { type: "doc.remove", path: ["layers", { id: first.id }] },
      { type: "doc.set", path: ["background"], value: "#ff0000" },
    ],
  });
  expect(work.json).toMatchObject({ applied: 2, unsavedChanges: 2 });
  expect((await call("project_summary")).json.layers).toEqual([]);
  expect((await call("project_summary", { path: ["background"] })).json.value).toBe("#ff0000");
  const saved = [(await call("project_save")).json.file, (await call("project_save")).json.file];
  expect(new Set(saved).size).toBe(2);
  const exported = [(await call("project_export")).json.file, (await call("project_export")).json.file];
  expect(exported).toEqual(["copia.png", "copia (2).png"]);
  expect(readFileSync(join(folder, "copia.png")).subarray(1, 4).toString()).toBe("PNG");
  const again = await call("project_open", { file: saved[0] });
  expect(again.json.layers).toEqual([]);
  expect(again.json.projectId).not.toBe(summary.json.projectId);
  expect(readFileSync(join(folder, "copia.estudio")).equals(original)).toBe(true);

  // Funciones de la app sobre la copia (ADR 0112): píxeles, geometría, importar y exportar.
  const run = async (action: string, params: Record<string, unknown> = {}) => {
    const result = await call("project_run", { action, params });
    expect(result.json.error, `${action}: ${result.json.error}`).toBeUndefined();
    return result.json;
  };
  const catalog = (await call("project_run")).json.actions.map((x: any) => x.action);
  expect(catalog).toEqual(expect.arrayContaining(["imagen.filtro", "seleccion.crear", "archivo.importar", "video.vertical-auto"]));
  expect((await call("project_run", { action: "archivo.listar" })).json.files).toContain("copia.png");
  expect((await call("project_run", { action: "archivo.importar", params: { file: "../copia.png" } })).error).toBe(true);
  await run("proyecto.nuevo", { name: "Del agente", width: 200, height: 120, background: "#ffffff" });
  await run("archivo.importar", { file: "copia.png" });
  const kinds = (await call("project_summary")).json.layers;
  const image = kinds.at(-1).id;
  const changes: [string, Record<string, unknown>][] = [
    ["imagen.filtro", { layerId: image, filter: "invert" }],
    ["seleccion.crear", { shape: "rect", x: 5, y: 5, width: 60, height: 40 }],
    ["imagen.capa", { layerId: image, op: "fill", color: "#00ff00" }],
    ["seleccion.crear", { shape: "none" }],
    [
      "imagen.pintar",
      {
        layerId: image,
        strokes: [
          {
            points: [
              { x: 10, y: 80 },
              { x: 150, y: 80 },
            ],
            size: 12,
            color: "#0000ff",
          },
        ],
      },
    ],
    [
      "imagen.retocar",
      {
        layerId: image,
        tool: "blur",
        points: [
          { x: 40, y: 40 },
          { x: 80, y: 40 },
        ],
        size: 30,
      },
    ],
    ["imagen.degradado", { layerId: image, from: { x: 0, y: 0 }, to: { x: 100, y: 0 }, color: "#000000", color2: "#ff0000" }],
    ["imagen.tamano", { op: "canvas", width: 240, height: 140 }],
    ["imagen.vectorizar", { layerId: image }],
  ];
  for (const [action, params] of changes) await run(action, params);
  const sky = await run("revelado.seleccionar", { layerId: image, subject: "sky" });
  expect(sky.messages.join(" ")).not.toContain("No se pudo detectar");
  console.log("cielo:", JSON.stringify(sky));
  const formats: string[] = [];
  for (const format of ["pdf", "svg"]) formats.push((await call("project_export", { format, name: "salida" })).json.file);
  expect(formats).toEqual(["salida.pdf", "salida.svg"]);
  expect((await call("project_propose", { name: "no" })).error).toBe(true);
  const own = (await call("project_save")).json.file;
  expect((await call("project_open", { file: own })).json.width).toBe(240);
  expect(readFileSync(join(folder, "copia.estudio")).equals(original)).toBe(true);

  // Video y modelos locales: corren también sin ventana.
  writeFileSync(join(folder, "voz.wav"), tone([1, 0, 1], 2));
  await run("proyecto.nuevo", { name: "Video", width: 320, height: 180 });
  await run("archivo.importar", { file: "voz.wav", space: "video" });
  const clips = async () => (await call("project_summary", { path: ["timeline", "tracks"] })).json.value.flatMap((t: any) => t.clips);
  const [voice] = await clips();
  await run("video.quitar-silencios", { clipId: voice.id });
  expect((await clips()).length).toBe(2);
  await run("archivo.importar", { file: "copia.png", space: "video" });
  await run("video.vertical-auto");
  const person = await call("project_run", { action: "video.recortar-persona", params: {} });
  // La imagen de la prueba no tiene a nadie: basta con que el modelo cargue y lo diga.
  expect(person.json.error).toContain("No encontré a ninguna persona");
  const movie = (await call("project_export", { format: "video", name: "montaje" })).json;
  expect(movie.file).toMatch(/^montaje\.(mp4|webm)$/);

  await client.close();
  expect(
    readdirSync(folder)
      .filter((f) => f !== ".firma")
      .sort(),
  ).toEqual(["copia.estudio", "sky.estudio-propuesta", ...saved, ...exported, ...formats, own, "voz.wav", movie.file].sort());

  // La persona: confía en la clave, abre la propuesta y la aplica a su proyecto.
  await dialog.getByLabel("Nombre del firmante").fill("Sky");
  await dialog.getByLabel("Clave de firma").fill(key);
  await dialog.getByRole("button", { name: "Confiar" }).click();
  const chooser = page.waitForEvent("filechooser");
  await dialog.getByRole("button", { name: "Abrir propuesta…" }).click();
  await (await chooser).setFiles(join(folder, "sky.estudio-propuesta"));
  await expect(page.getByTestId("proposal-review")).toContainText("Fondo");
  await dialog.getByRole("button", { name: "Aplicar" }).click();
  await expect(dialog).toHaveCount(0);
  const after = await layers();
  expect(after.map((l: any) => l.name)).toContain("Fondo");
  expect(after).toHaveLength(2);
  expect(errors).toEqual([]);
});

/** Una fila por función declarada (ADR 0112): todas corren sobre la copia, o dicen por qué no. */
test("cada función para agentes hace lo suyo sobre la copia", async ({ browserName: _browser }, info) => {
  test.skip(process.platform !== "linux", "El paquete de copia es para Linux.");
  test.setTimeout(420_000);
  const folder = info.outputPath("copias");
  mkdirSync(folder, { recursive: true });
  for (const name of ["prueba.dng", "prueba.psd", "persona.jpg", "persona.webm", "cielo.jpg"])
    copyFileSync(path(`fixtures/${name}`), join(folder, name));
  // pdfjs-dist es dependencia de la app y trae una fuente TrueType suelta.
  const app = createRequire(path("../apps/desktop/package.json"));
  const font = join(app.resolve("pdfjs-dist/package.json"), "../standard_fonts/LiberationSans-Regular.ttf");
  copyFileSync(font, join(folder, "letra.ttf"));
  writeFileSync(join(folder, "perfil.icc"), Buffer.from(syntheticCmykIcc()));
  writeFileSync(join(folder, "voz.wav"), tone([1, 0, 1], 2));
  writeFileSync(join(folder, "textos.srt"), "1\n00:00:00,500 --> 00:00:01,500\nHola\n");
  writeFileSync(
    join(folder, "look.xmp"),
    '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF><rdf:Description xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/" crs:Exposure2012="+0.50"/></rdf:RDF></x:xmpmeta>',
  );
  writeFileSync(
    join(folder, "formas.svg"),
    '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect x="10" y="10" width="100" height="100" fill="#f00"/><rect x="60" y="60" width="100" height="100" fill="#00f"/><path d="M10 180 L100 130 L200 180" stroke="#000" stroke-width="6" fill="none"/></svg>',
  );
  const { client, call } = await connect(info, folder);

  const used = new Set<string>();
  const summary = async () => (await call("project_summary")).json;
  const layers = async () => (await summary()).layers as { id: string; kind: string }[];
  const value = async (...at: unknown[]) => (await call("project_summary", { path: at })).json.value;
  const clips = async () => ((await value("timeline", "tracks")) as any[]).flatMap((t) => t.clips);
  /** Corre la función y exige que cambie la copia. */
  const run = async (action: string, params: Record<string, unknown> = {}) => {
    used.add(action);
    const { json } = await call("project_run", { action, params });
    expect(json.error, `${action} ${JSON.stringify(params)}: ${json.error}`).toBeUndefined();
    expect(json.changed, `${action} ${JSON.stringify(params)}: ${JSON.stringify(json.messages)}`).toBe(true);
    return json;
  };
  /** Funciones que no cambian el documento, o que aquí deben explicar por qué no. */
  const says = async (action: string, params: Record<string, unknown>, text?: string) => {
    used.add(action);
    const { json } = await call("project_run", { action, params });
    if (text) expect(`${json.error ?? ""} ${(json.messages ?? []).join(" ")}`, action).toContain(text);
    else expect(json.error, `${action}: ${json.error}`).toBeUndefined();
  };
  const blank = (width = 300, height = 200) => run("proyecto.nuevo", { width, height, background: "#ffffff" });
  const bring = (file: string, more: Record<string, unknown> = {}) => run("archivo.importar", { file, ...more });

  await blank();
  // Nada fuera de la lista, y nada con argumentos de más.
  for (const action of ["toString", "ejecutar_comando", "publicar", "ia.generar-imagen", "cuenta.cambiar"])
    expect((await call("project_run", { action })).json.error).toContain("No existe esa función");
  expect((await call("project_run", { action: "proyecto.nuevo", params: { shell: "ls" } })).json.error).toContain("Argumentos de");

  // Selección y píxeles.
  await bring("cielo.jpg");
  const photo = async () => (await layers()).filter((l) => l.kind === "raster").at(-1)!.id;
  let image = await photo();
  await run("revelado.seleccionar", { layerId: image, subject: "sky" });
  await says("seleccion.crear", { shape: "rect", x: 20, y: 20, width: 80, height: 60 });
  for (const params of [{ op: "invert" }, { op: "grow", px: 4 }, { op: "refine", smooth: 4 }]) await says("seleccion.ajustar", params);
  await run("seleccion.canal", { op: "save", name: "zona" });
  const [channel] = await value("channels");
  await says("seleccion.canal", { op: "load", channelId: channel.id });
  await says("seleccion.canal", { op: "color", channel: "lum" });
  await says("seleccion.crear", { shape: "rect", x: 30, y: 30, width: 40, height: 40 });
  await run("imagen.rellenar", { layerId: image, op: "surroundings" });
  await run("imagen.rellenar", { layerId: image, op: "move", dx: 20, dy: 0 });
  await run("imagen.rellenar", { layerId: image, op: "patch", dx: 30, dy: 10 });
  await says("seleccion.crear", { shape: "none" });
  await run("imagen.filtro", { layerId: image, filter: "invert" });
  await run("imagen.pintar", {
    layerId: image,
    strokes: [
      {
        points: [
          { x: 10, y: 10 },
          { x: 90, y: 40 },
        ],
        size: 10,
        color: "#00ff00",
      },
    ],
  });
  await run("imagen.retocar", { layerId: image, tool: "clone", points: [{ x: 120, y: 60 }], source: { x: 20, y: 20 }, size: 30 });
  await run("imagen.degradado", { layerId: image, from: { x: 0, y: 0 }, to: { x: 100, y: 0 }, color: "#000000", color2: "#ff0000" });
  await run("imagen.licuar", {
    layerId: image,
    strokes: [
      {
        points: [
          { x: 50, y: 50 },
          { x: 90, y: 70 },
        ],
        size: 80,
        strength: 1,
      },
    ],
  });
  await run("imagen.deformar", { layerId: image, op: "skew", skewX: 8 });
  await run("imagen.deformar", {
    layerId: image,
    op: "puppet",
    pins: [
      { x: 10, y: 10, tx: 30, ty: 20 },
      { x: 100, y: 100, tx: 100, ty: 100 },
    ],
  });
  await run("imagen.capa", { layerId: image, op: "flip-h" });
  await run("imagen.capa", { layerId: image, op: "mask-hide" });
  await run("imagen.capa", { layerId: image, op: "mask-delete" });
  await bring("look.xmp", { layerId: image });
  await run("imagen.recortar", { x: 0, y: 0, width: 250, height: 180 });
  await run("imagen.tamano", { op: "image", width: 200, height: 150 });
  await says("archivo.importar", { file: "cielo.jpg", replaceLayerId: image }, "objeto inteligente");
  await run("imagen.vectorizar", { layerId: await photo() });

  // RAW, PSD, fuente y perfil.
  await bring("prueba.dng", { asProject: true });
  image = await photo();
  expect(((await summary()).width as number) > 50).toBe(true);
  await run("imagen.filtro", { layerId: image, filter: "invert" });
  await bring("prueba.psd");
  expect((await layers()).length).toBeGreaterThan(0);
  await says("archivo.importar", { file: "letra.ttf" });
  await says("archivo.importar", { file: "perfil.icc" }, "Perfil CMYK cargado");

  // Vectores.
  await blank();
  await bring("formas.svg", { space: "vector" });
  const vector = async () => (await layers()).filter((l) => l.kind !== "raster").map((l) => l.id);
  let ids = await vector();
  expect(ids.length).toBeGreaterThanOrEqual(3);
  await run("vector.organizar", { layerIds: ids, op: "align", mode: "left" });
  await run("vector.organizar", { layerIds: ids, op: "group" });
  await run("vector.combinar", { layerIds: ids.slice(0, 2), op: "union" });
  ids = await vector();
  ids = await vector();
  await run("vector.trazado", { layerIds: ids.slice(0, 1), op: "offset", distance: 8 });
  await run("vector.envoltura", { layerIds: ids.slice(0, 1), bend: 0.6 });
  await blank();
  await bring("formas.svg", { space: "vector" });
  const line = (await vector()).at(-1)!;
  await run("vector.cortar", { layerId: line, nodes: [{ sub: 0, idx: 1 }] });
  await run("vector.generativa", { kind: "espiral" });

  // Video.
  await blank(320, 180);
  await bring("voz.wav", { space: "video" });
  await run("video.quitar-silencios", { clipId: (await clips())[0].id });
  await bring("textos.srt");
  // Con el paquete armado hay motor de voz y el montaje son tonos: lo que dice depende de eso.
  used.add("video.subtitulos");
  const subs = (await call("project_run", { action: "video.subtitulos", params: {} })).json;
  // Sobre tonos, el modelo puede no oír nada o inventar una línea: en ambos casos el motor funcionó.
  expect(`${subs.error ?? ""} ${(subs.messages ?? []).join(" ")}`).toMatch(
    process.env.ESTUDIO_COPY_PACKAGE ? /No se oyó ninguna frase|subtítulos creados/ : /motor de voz/,
  );
  await bring("persona.webm", { space: "video", addToTimeline: false });
  const media = Object.values((await value("timeline", "media")) as Record<string, any>).find((m) => m.kind === "video");
  await run("video.anadir", { mediaId: media.id, at: 0 });
  const video = async () => (await clips()).find((c) => c.mediaId === media.id);
  await says("video.golpes", { every: 2 }, "golpes");
  await run("video.congelar", { time: 0.2, seconds: 0.5, clipId: (await video()).id });
  await says("video.seguir", { clipId: (await video()).id, time: 0.1, x: 0, y: 0 });
  await says("video.estabilizar", { clipId: (await video()).id });
  await run("video.sticker", { id: "estrella", time: 0.1 });
  await run("video.vertical-auto");
  await says("video.recortar-persona", { clipId: (await video()).id });

  // Todas las salidas.
  for (const format of [
    "png",
    "jpg",
    "pdf",
    "svg",
    "video",
    "psd",
    "tiff",
    "web",
    "eps",
    "html",
    "carrusel",
    "paginas",
    "audio",
    "gif",
    "rive",
  ]) {
    const { json, error } = await call("project_export", { format, name: `todo-${format}` });
    // La web y Rive piden pantallas de UI y el carrusel, láminas: sin ellas lo dice.
    if (format === "html" || format === "carrusel" || format === "rive") {
      expect(json.error).toContain("Este proyecto no tiene");
      continue;
    }
    expect(error, `${format}: ${json.error}`).toBe(false);
    expect(statSync(join(folder, json.file)).size, format).toBeGreaterThan(40);
  }

  // Patrones, historial, constructor de formas y pintura interactiva.
  await blank();
  await bring("cielo.jpg");
  const painted = (await layers()).filter((l) => l.kind === "raster").at(-1)!.id;
  await run("imagen.patron", { op: "fill", layerId: painted, pattern: "cuadros" });
  await says("seleccion.crear", { shape: "rect", x: 0, y: 0, width: 40, height: 40 });
  await says("imagen.patron", { op: "define" }, "guardado");
  await says("seleccion.crear", { shape: "none" });
  const stroke = [
    { x: 100, y: 100 },
    { x: 160, y: 100 },
  ];
  await run("imagen.retocar", { layerId: painted, tool: "pattern", pattern: "puntos", points: stroke, size: 30 });
  const saved2 = (await call("project_save")).json.file;
  await call("project_open", { file: saved2 });
  await run("imagen.filtro", { layerId: painted, filter: "invert" });
  await run("imagen.retocar", { layerId: painted, tool: "history", step: 0, points: stroke, size: 30 });
  await blank();
  await bring("formas.svg", { space: "vector" });
  const [first2, second2] = await vector();
  const corner = async (id: string) => (await value("layers", { id })) as { x: number; y: number };
  const one = await corner(first2);
  const two = await corner(second2);
  await run("vector.pintar", { layerIds: [first2], at: { x: one.x + 20, y: one.y + 20 }, color: "#00ff00" });
  await run("vector.constructor", {
    layerIds: [first2, second2],
    points: [
      { x: one.x + 20, y: one.y + 20 },
      { x: two.x + 90, y: two.y + 90 },
    ],
  });

  // Perfil y calendario: el agente prepara las publicaciones y saca los archivos; publicar sigue fuera.
  await blank();
  for (const format of ["calendario", "paquete", "perfil"]) expect((await call("project_export", { format })).error, format).toBe(true);
  await run("archivo.importar", { file: "cielo.jpg", post: "foto" });
  const [post] = (await value("content", "profile", "posts")) as { id: string }[];
  const at = ["content", "profile", "posts", { id: post.id }];
  const dated = await call("project_apply", {
    commands: [
      { type: "doc.set", path: [...at, "at"], value: "2031-05-04T10:30" },
      { type: "doc.set", path: [...at, "network"], value: "instagram" },
      { type: "doc.set", path: [...at, "remind"], value: 30 },
    ],
  });
  expect(dated.error, dated.json.error).toBe(false);
  for (const format of ["calendario", "paquete", "perfil"]) {
    const { json, error } = await call("project_export", { format, name: `redes-${format}` });
    expect(error, `${format}: ${json.error}`).toBe(false);
    expect(statSync(join(folder, json.file)).size, format).toBeGreaterThan(40);
  }
  expect(readFileSync(join(folder, "redes-calendario.ics"), "utf8")).toContain("BEGIN:VALARM");

  // Rive sale de un proyecto con pantallas; los datos los pone el propio agente.
  await blank(400, 800);
  const added = await call("project_apply", {
    commands: [{ type: "doc.set", path: ["ui"], value: addNode(createUiData(), newUiNode("frame", { w: 360, h: 640 }), null) }],
  });
  expect(added.error, added.json.error).toBe(false);
  const riv = await call("project_export", { format: "rive", name: "prototipo" });
  expect(riv.json.file).toBe("prototipo.riv");
  expect(readFileSync(join(folder, "prototipo.riv")).subarray(0, 4).toString()).toBe("RIVE");

  // La tabla cubre el catálogo entero: una función nueva sin fila hace fallar esta prueba.
  const catalog = (await call("project_run")).json.actions.map((x: any) => x.action);
  expect([...used].filter((a) => catalog.includes(a)).sort()).toEqual([...catalog].sort());
  await client.close();
});
