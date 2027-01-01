/**
 * La auditoría de Sky (31 dic 2026) como prueba: cada cosa que en la 0.1.11 no se podía, hecha y comprobada con el
 * servidor de copias. Con ESTUDIO_COPY_PACKAGE corre contra el paquete armado.
 */
import { copyFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { createCarousel } from "../packages/document/src/content/social";
import { createDocument, newShapeLayer, newTextLayer } from "../packages/document/src/document";
import { newComposition } from "../packages/document/src/motion";
import { addNode, createUiData, newUiNode } from "../packages/document/src/ui/model";
import { connect, path, tone } from "./copia-helpers";

test("lo que la auditoría de Sky marcaba como imposible", async ({ browserName: _browser }, info) => {
  test.skip(process.platform !== "linux", "El paquete de copia es para Linux.");
  test.setTimeout(420_000);
  const folder = info.outputPath("copias");
  mkdirSync(folder, { recursive: true });
  for (const name of ["prueba.dng", "persona.webm", "cielo.jpg"]) copyFileSync(path(`fixtures/${name}`), join(folder, name));
  writeFileSync(join(folder, "voz.wav"), tone([1, 0, 1], 2));
  writeFileSync(join(folder, "textos.srt"), "1\n00:00:00,500 --> 00:00:01,500\nHola\n");
  const { client, call } = await connect(info, folder);

  const ok = async (name: string, args: Record<string, unknown> = {}) => {
    const result = await call(name, args);
    expect(result.error, `${name}: ${result.json.error}`).toBe(false);
    return result.json;
  };
  const run = async (action: string, params: Record<string, unknown> = {}) => {
    const json = await ok("project_run", { action, params });
    expect(json.changed, `${action}: ${JSON.stringify(json.messages)}`).toBe(true);
  };
  const apply = (...commands: Record<string, unknown>[]) => ok("project_apply", { commands });
  const set = (path_: unknown[], value: unknown) => ({ type: "doc.set", path: path_, value });
  const insert = (path_: unknown[], value: unknown) => ({ type: "doc.insert", path: path_, value });
  const remove = (path_: unknown[]) => ({ type: "doc.remove", path: path_ });
  const value = async (...at: unknown[]) => (await ok("project_summary", { path: at })).value;
  const layers = async () => (await ok("project_summary")).layers as any[];
  const last = async () => (await layers()).at(-1);
  const exported = async (format: string) => {
    const json = await ok("project_export", { format, name: `salida-${format}` });
    expect(statSync(join(folder, json.file)).size).toBeGreaterThan(40);
    return json.file as string;
  };

  const rows: { punto: string; error?: string }[] = [];
  const check = async (punto: string, proof: () => Promise<unknown>) => {
    try {
      await proof();
      rows.push({ punto });
    } catch (e) {
      rows.push({ punto, error: (e as Error).message.split("\n").slice(0, 3).join(" ") });
    }
  };

  const text = newTextLayer({ x: 20, y: 20, text: "Antes", id: "t1" });
  const box = newShapeLayer({ x: 40, y: 60, width: 100, height: 80, fill: "#ff0000", id: "s1" } as never);

  await check("Crear proyectos", () => run("proyecto.nuevo", { name: "Auditoría", width: 400, height: 300, background: "#ffffff" }));
  await check("Guardar y volver a abrir", async () => {
    const { file } = await ok("project_save");
    expect((await ok("project_open", { file })).width).toBe(400);
  });
  await check("Ajustes del lienzo", async () => {
    await apply(set(["width"], 500), set(["background"], "#eeeeee"));
    expect((await ok("project_summary")).width).toBe(500);
  });
  await check("Mesas de trabajo", async () => {
    await apply(insert(["artboards"], { id: "m2", name: "Mesa 2", x: 600, y: 0, width: 200, height: 200 }));
    expect(await value("artboards", { id: "m2" })).toMatchObject({ width: 200 });
  });
  await check("Crear formas", async () => {
    await apply(insert(["layers"], box));
    expect(await last()).toMatchObject({ id: "s1", kind: "shape" });
  });
  await check("Editar formas (relleno, tamaño)", async () => {
    await apply(set(["layers", { id: "s1" }, "fill"], "#00ff00"), set(["layers", { id: "s1" }, "width"], 120));
    expect(await value("layers", { id: "s1" }, "width")).toBe(120);
  });
  await check("Editar un texto existente (contenido, fuente, tamaño, color)", async () => {
    await apply(insert(["layers"], text));
    const at = (key: string) => ["layers", { id: "t1" }, key];
    await apply(set(at("text"), "Después"), set(at("fontFamily"), "Georgia"), set(at("fontSize"), 60), set(at("color"), "#0000ff"));
    expect(await value("layers", { id: "t1" })).toMatchObject({ text: "Después", fontFamily: "Georgia", fontSize: 60, color: "#0000ff" });
  });
  await check("Duplicar capas", async () => {
    await apply(insert(["layers"], { ...box, id: "s2", x: 90 }));
    expect((await layers()).map((l) => l.id)).toContain("s2");
  });
  await check("Borrar capas", async () => {
    await apply(remove(["layers", { id: "s2" }]));
    expect((await layers()).map((l) => l.id)).not.toContain("s2");
  });
  await check("Agrupar capas", async () => {
    await apply(
      set(["layers", { id: "s1" }, "groupId"], "g1"),
      set(["layers", { id: "t1" }, "groupId"], "g1"),
      insert(["groups"], { id: "g1", name: "Grupo" }),
    );
    expect((await layers()).filter((l) => l.groupId === "g1")).toHaveLength(2);
  });
  await check("Bloquear y desbloquear capas", async () => {
    await apply(set(["layers", { id: "s1" }, "locked"], true));
    expect((await call("project_apply", { commands: [set(["layers", { id: "s1" }, "width"], 10)] })).error).toBe(true);
    await apply(set(["layers", { id: "s1" }, "locked"], false), set(["layers", { id: "s1" }, "width"], 110));
  });
  await check("Estilos de capa", async () => {
    await apply(set(["layers", { id: "s1" }, "fx"], { shadow: { enabled: true, color: "#000000", opacity: 0.5, dx: 4, dy: 4, blur: 8 } }));
    expect(await value("layers", { id: "s1" }, "fx", "shadow", "blur")).toBe(8);
  });
  await check("Ajustes no destructivos", async () => {
    await run("archivo.importar", { file: "cielo.jpg" });
    const image = (await last()).id;
    await apply(set(["layers", { id: image }, "adjustments"], { exposure: 1 }));
    expect(await value("layers", { id: image }, "adjustments", "exposure")).toBe(1);
  });
  const image = async () => (await layers()).filter((l) => l.kind === "raster").at(-1).id as string;
  await check("Crear imágenes (importar de la carpeta)", async () => expect(await image()).toBeTruthy());
  await check("Filtros", async () => run("imagen.filtro", { layerId: await image(), filter: "invert" }));
  await check("Selecciones", async () => {
    await ok("project_run", { action: "seleccion.crear", params: { shape: "rect", x: 10, y: 10, width: 80, height: 60 } });
    await run("seleccion.canal", { op: "save", name: "zona" });
    await ok("project_run", { action: "seleccion.crear", params: { shape: "none" } });
  });
  await check("Recorte", async () => {
    await run("imagen.recortar", { x: 0, y: 0, width: 380, height: 260 });
    expect((await ok("project_summary")).width).toBe(380);
  });
  await check("Transformación", async () => run("imagen.capa", { layerId: await image(), op: "transform", scale: 80, angle: 10 }));
  await check("Máscaras", async () => {
    const id = await image();
    await run("imagen.capa", { layerId: id, op: "mask-reveal" });
    await run("imagen.capa", { layerId: id, op: "mask-invert" });
    await run("imagen.capa", { layerId: id, op: "mask-delete" });
    await apply(set(["layers", { id }, "clip"], true));
  });
  await check("Pintura, pinceles y trazos", async () => {
    await run("proyecto.nuevo", { width: 200, height: 200, background: "#ffffff" });
    await run("archivo.importar", { file: "cielo.jpg" });
    await run("imagen.pintar", {
      layerId: await image(),
      strokes: [
        {
          points: [
            { x: 10, y: 10 },
            { x: 150, y: 150 },
          ],
          size: 16,
          color: "#ff0000",
        },
      ],
    });
  });
  await check("Retoque", async () =>
    run("imagen.retocar", {
      layerId: await image(),
      tool: "blur",
      points: [
        { x: 40, y: 40 },
        { x: 80, y: 80 },
      ],
      size: 30,
    }),
  );
  await check("Combinar capas", async () => {
    const before = (await layers()).length;
    await apply(insert(["layers"], { ...box, id: "s3" }));
    await run("imagen.capa", { layerId: "s3", op: "rasterize" });
    await run("imagen.capa", { layerId: (await last()).id, op: "merge-down" });
    expect((await layers()).length).toBeLessThanOrEqual(before);
  });
  await check("Vectorizar", async () => run("imagen.vectorizar", { layerId: await image() }));
  await check("Texto a trazados", async () => {
    await apply(insert(["layers"], { ...text, id: "t2", text: "Hola" }));
    await run("vector.trazado", { layerIds: ["t2"], op: "text-to-paths" });
  });

  const square = (id: string, x: number) => ({
    id,
    kind: "path",
    name: id,
    visible: true,
    locked: false,
    opacity: 1,
    blendMode: "normal",
    x,
    y: 20,
    fill: "#ff0000",
    stroke: null,
    strokeWidth: 0,
    dash: [],
    cap: "butt",
    join: "miter",
    miterLimit: 4,
    fillRule: "nonzero",
    subpaths: [
      {
        closed: true,
        nodes: [
          [0, 0],
          [60, 0],
          [60, 60],
          [0, 60],
        ].map(([a, b]) => ({ x: a, y: b, inX: 0, inY: 0, outX: 0, outY: 0 })),
      },
    ],
  });
  await check("Vector: crear trazados y mover nodos", async () => {
    await run("proyecto.nuevo", { width: 400, height: 300 });
    await apply(insert(["layers"], square("p1", 20)), insert(["layers"], square("p2", 50)));
    await apply(set(["layers", { id: "p1" }, "subpaths", 0, "nodes", 1, "x"], 90));
    expect(await value("layers", { id: "p1" }, "subpaths", 0, "nodes", 1, "x")).toBe(90);
  });
  await check("Vector: rellenos y degradados", async () => {
    await apply(
      set(["layers", { id: "p1" }, "fill"], {
        type: "linear",
        angle: 45,
        stops: [
          { offset: 0, color: "#000000" },
          { offset: 1, color: "#ffffff" },
        ],
      }),
    );
    expect(await value("layers", { id: "p1" }, "fill", "type")).toBe("linear");
  });
  await check("Vector: operaciones entre formas", () => run("vector.combinar", { layerIds: ["p1", "p2"], op: "union" }));

  await check("Abrir RAW", () => run("archivo.importar", { file: "prueba.dng", asProject: true }));
  await check("Ajustes de revelado", async () => {
    const id = await image();
    await apply(set(["layers", { id }, "adjustments"], { exposure: 0.5, contrast: 20, highlights: -30, temperature: 10, saturation: 15 }));
    expect(await value("layers", { id }, "adjustments", "contrast")).toBe(20);
  });

  const clips = async () => ((await value("timeline", "tracks")) as any[]).flatMap((t) => t.clips);
  await check("Importar video y audio", async () => {
    await run("proyecto.nuevo", { width: 320, height: 180 });
    await run("archivo.importar", { file: "voz.wav", space: "video" });
    await run("archivo.importar", { file: "persona.webm", space: "video" });
    expect((await clips()).length).toBe(2);
  });
  await check("Clips y pistas", async () => {
    const tracks = (await value("timeline", "tracks")) as any[];
    const track = tracks.find((t) => t.kind === "video" && t.clips.length);
    await apply(
      set(["timeline", "tracks", { id: track.id }, "clips", { id: track.clips[0].id }, "start"], 1),
      set(["timeline", "tracks", { id: track.id }, "muted"], true),
    );
    expect((await clips()).some((c) => c.start === 1)).toBe(true);
  });
  await check("Audio", async () => {
    const tracks = (await value("timeline", "tracks")) as any[];
    const track = tracks.find((t) => t.kind === "audio" && t.clips.length);
    await apply(set(["timeline", "tracks", { id: track.id }, "clips", { id: track.clips[0].id }, "volume"], 0.5));
    await run("video.quitar-silencios", { clipId: track.clips[0].id });
  });
  await check("Subtítulos (desde .srt y editarlos)", async () => {
    await run("archivo.importar", { file: "textos.srt" });
    const tracks = (await value("timeline", "tracks")) as any[];
    const track = tracks.find((t) => t.clips.some((c: any) => c.kind === "title"));
    const title = track.clips.find((c: any) => c.kind === "title");
    await apply(set(["timeline", "tracks", { id: track.id }, "clips", { id: title.id }, "name"], "Subtítulo corregido"));
  });
  await check("Exportar VIDEO final", () => exported("video"));
  await check("Composiciones y animaciones (Motion)", async () => {
    await apply(insert(["layers"], { ...box, id: "a1" }));
    const comp = newComposition("Entrada", 30, 3);
    await apply(insert(["timeline", "comps"], comp));
    const anim = {
      values: {},
      tracks: {
        x: [
          { id: "k1", t: 0, v: 0, ease: [0, 0, 1, 1] },
          { id: "k2", t: 1, v: 120, ease: [0, 0, 1, 1] },
        ],
      },
      parentId: null,
      pathLayerId: null,
      autoOrient: false,
      inT: 0,
      outT: null,
    };
    await apply(set(["timeline", "comps", { id: comp.id }, "anims", "a1"], anim));
    expect(await value("timeline", "comps", { id: comp.id }, "anims", "a1", "tracks", "x")).toHaveLength(2);
  });

  await check("UI: páginas y pantallas", async () => {
    await run("proyecto.nuevo", { width: 400, height: 800 });
    const first = newUiNode("frame", { id: "f1", w: 360, h: 640 });
    const ui = addNode(addNode(createUiData(), first, null), newUiNode("frame", { id: "f2", x: 420, w: 360, h: 640 }), null);
    await apply(set(["ui"], ui), insert(["ui", "pages"], { id: "pg2", name: "Página 2", roots: [] }));
    expect(await value("ui", "pages")).toHaveLength(2);
  });
  await check("UI: componentes", async () => {
    await apply(set(["ui", "components", "c1"], { id: "c1", name: "Botón", rootId: "f2" }));
    expect(await value("ui", "components", "c1", "name")).toBe("Botón");
  });
  await check("UI: prototipos", async () => {
    await apply(
      set(
        ["ui", "nodes", "f1", "interactions"],
        [{ id: "i1", trigger: "click", delay: 0, action: "navigate", target: "f2", transition: "dissolve" }],
      ),
    );
    expect(await value("ui", "nodes", "f1", "interactions")).toHaveLength(1);
  });
  const made = createCarousel(createDocument(), { slides: 3 }).doc;
  await check("Carruseles", async () => {
    await run("proyecto.nuevo", { width: 1080, height: 1350 });
    await apply(set(["artboards"], made.artboards), ...made.layers.map((l) => insert(["layers"], l)), set(["content"], made.content));
    expect((await value("content", "carousels"))[0].slideIds).toHaveLength(3);
  });
  await check("Exportar carrusel", () => exported("carrusel"));
  await check("Calendario", async () => {
    await apply(
      set(["content", "profile"], {
        name: "Marca",
        handle: "marca",
        bio: "",
        posts: [
          {
            id: "post1",
            kind: "carrusel",
            carouselId: made.content!.carousels[0].id,
            caption: "Lanzamiento",
            at: "2027-01-05T10:00",
            status: "programada",
            network: "instagram",
          },
        ],
      }),
    );
    expect(await value("content", "profile", "posts")).toHaveLength(1);
  });
  await check("Kit de marca", async () => {
    await apply(
      set(["brand"], {
        name: "Marca",
        colors: [{ id: "col1", name: "Azul", value: "#0000ff" }],
        fonts: { heading: "Georgia", body: "Georgia" },
        logos: [],
      }),
    );
    expect(await value("brand", "colors")).toHaveLength(1);
  });

  for (const format of ["png", "jpg", "pdf", "psd"]) await check(`Exportar ${format.toUpperCase()} final`, () => exported(format));
  await check("Exportar a Rive", async () => {
    await run("proyecto.nuevo", { width: 400, height: 800 });
    await apply(set(["ui"], addNode(createUiData(), newUiNode("frame", { w: 360, h: 640 }), null)));
    expect(
      readFileSync(join(folder, await exported("rive")))
        .subarray(0, 4)
        .toString(),
    ).toBe("RIVE");
  });

  // Lo que suma la v0.1.13.
  await check("Comentar y responder", async () => {
    await run("proyecto.nuevo", { width: 400, height: 400 });
    await apply(
      { type: "comment.add", commentId: "comentario-1", text: "Revisar" },
      { type: "comment.reply", commentId: "comentario-1", replyId: "respuesta-1", text: "Hecho" },
    );
    expect(await value("review", "comments", { id: "comentario-1" })).toMatchObject({ agent: true });
  });
  await check("Elementos, plantillas y presentación con plantilla", async () => {
    await apply(
      { type: "element.insert", elementId: "sello-nuevo", id: "sello-prueba" },
      { type: "video.addTemplate", template: "intro", id: "intro-prueba", at: 0 },
      { type: "deck.create", deckId: "presentacion-1", template: "propuesta" },
    );
    expect((await layers()).length).toBeGreaterThan(1);
  });
  await check("Mezclador y capa de ajuste", async () => {
    const tracks = (await value("timeline", "tracks")) as { id: string }[];
    await apply(set(["timeline", "tracks", { id: tracks[0].id }, "volume"], 0.5));
  });
  await check("Importar Lottie", async () => {
    const ks = { p: { a: 0, k: [100, 100, 0] } };
    const rect = { ty: "rc", p: { a: 0, k: [0, 0] }, s: { a: 0, k: [50, 50] }, r: { a: 0, k: 0 } };
    const fill = { ty: "fl", c: { a: 0, k: [1, 0, 0, 1] }, o: { a: 0, k: 100 } };
    writeFileSync(
      join(folder, "anim.json"),
      JSON.stringify({
        v: "5.7.0",
        fr: 30,
        ip: 0,
        op: 30,
        w: 200,
        h: 200,
        layers: [{ ty: 4, nm: "Caja", ip: 0, op: 30, st: 0, ks, shapes: [rect, fill] }],
      }),
    );
    await run("archivo.importar", { file: "anim.json" });
  });
  await check("Exportar a React", async () => {
    await run("proyecto.nuevo", { width: 400, height: 800 });
    await apply(set(["ui"], addNode(createUiData(), newUiNode("frame", { w: 360, h: 640 }), null)));
    await exported("react");
  });
  await check("RAW a 16 bits y exportarlo", async () => {
    await run("proyecto.nuevo", { width: 400, height: 300 });
    await ok("project_run", { action: "archivo.importar", params: { file: "prueba.dng", asProject: true } });
    await exported("foto16");
  });

  await client.close();
  writeFileSync(info.outputPath("auditoria.txt"), rows.map((r) => `${r.error ? "FALLA" : "ok"}\t${r.punto}\t${r.error ?? ""}`).join("\n"));
  console.log(rows.map((r) => `${r.error ? "FALLA" : "ok   "} ${r.punto} ${r.error ?? ""}`).join("\n"));
  expect(rows.filter((r) => r.error)).toEqual([]);
});
