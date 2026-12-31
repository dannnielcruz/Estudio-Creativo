import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { expect, test } from "@playwright/test";
import { addRectLayer, boot, createFromHome } from "./helpers";

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));
// El SDK es una dependencia del paquete de copia, no de la raíz.
const sdk = createRequire(path("../tools/copia/package.json"));
const load = (id: string) => import(pathToFileURL(sdk.resolve(id)).href);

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

  // La máquina del agente: la página sin interfaz y el servidor del paquete, con una clave fija en lugar del puente.
  const dist = info.outputPath("dist");
  execFileSync("pnpm", ["exec", "vite", "build", "--config", "vite.copy.config.ts", "--outDir", join(dist, "page")], {
    cwd: path("../apps/desktop"),
  });
  writeFileSync(join(dist, "version.txt"), "0.0.0\n");
  const bridge = info.outputPath("puente");
  writeFileSync(bridge, `#!/bin/sh\necho ${"07".repeat(32)}\n`);
  chmodSync(bridge, 0o755);
  const { Client } = await load("@modelcontextprotocol/sdk/client/index.js");
  const { StdioClientTransport } = await load("@modelcontextprotocol/sdk/client/stdio.js");
  const client = new Client({ name: "e2e", version: "1.0.0" });
  // Con ESTUDIO_COPY_PACKAGE (carpeta de un paquete ya armado) se prueba el paquete tal cual, sin nada del repositorio.
  const packaged = process.env.ESTUDIO_COPY_PACKAGE;
  const server = packaged
    ? {
        command: join(packaged, "estudio-copia"),
        args: ["--folder", folder],
        env: { HOME: process.env.HOME ?? "/tmp", PATH: "/usr/bin:/bin" },
      }
    : null;
  await client.connect(
    new StdioClientTransport(
      server ?? {
        command: process.execPath,
        args: [path("../tools/copia/src/server.mjs"), "--folder", folder],
        env: {
          ...(process.env as Record<string, string>),
          ESTUDIO_COPY_PAGE: join(dist, "page"),
          ESTUDIO_MCP_BIN: bridge,
          ESTUDIO_CHROMIUM: process.env.PW_CHROMIUM ?? "",
        },
      },
    ),
  );
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result = await client.callTool({ name, arguments: args }, undefined, { timeout: 90_000 });
    const content = result.content as any[];
    return { error: !!result.isError, content, json: JSON.parse(content.find((c) => c.type === "text").text) };
  };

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

  await client.close();
  expect(
    readdirSync(folder)
      .filter((f) => f !== ".firma")
      .sort(),
  ).toEqual(["copia.estudio", "sky.estudio-propuesta", ...saved, ...exported].sort());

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
