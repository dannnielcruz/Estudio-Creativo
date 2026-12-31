import { expect, test } from "@playwright/test";
import { installTauriMock } from "./tauri-mock";
import { addRectLayer, boot, createFromHome } from "./helpers";

const agents = (page: import("@playwright/test").Page) => page.evaluate(() => (window as any).__agents);

test("dar permiso a un agente: trabaja en una copia y el original no cambia; pausarlo y revocarlo", async ({ page }) => {
  await installTauriMock(page, []);
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  await addRectLayer(page);
  await expect(page.getByTestId("agents-indicator")).toHaveCount(0);

  await page.keyboard.press("Control+k");
  await page.keyboard.type("agentes de ia");
  await page.keyboard.press("Enter");
  const dialog = page.getByTestId("agents-dialog");
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId("agents-enabled")).not.toBeChecked();
  await page.getByTestId("agents-enabled").click();
  await expect(page.getByTestId("agents-enabled")).toBeChecked();
  await dialog.getByLabel("Nombre del agente").fill("Sky");
  // Los bytes guardados del original, antes de que el agente entre.
  const stored = (id: string) =>
    page.evaluate(
      (key) =>
        new Promise<string>((resolve, reject) => {
          const open = indexedDB.open("estudio-creativo", 1);
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const get = open.result.transaction("projects").objectStore("projects").get(key);
            get.onsuccess = () => resolve(Array.from(get.result as Uint8Array).join(","));
          };
        }),
      id,
    );
  await page.evaluate(() => (window as any).__studio.useApp.getState().flush());
  const original = await page.evaluate(() => {
    const { doc } = (window as any).__studio.useApp.getState();
    return { id: doc.id, name: doc.name, layers: doc.layers.length };
  });
  await page.waitForTimeout(1500); // que termine el autoguardado en curso
  const before = await stored(original.id);
  await dialog.getByRole("button", { name: /Crear copia de/ }).click();
  await expect(page.getByTestId("agent-row")).toContainText("Este proyecto");
  await expect(page.getByTestId("agents-config")).toContainText("--agent");

  // Una petición del canal sobre el proyecto abierto se contesta con su resumen; sobre otro, no.
  const projectId = (await agents(page)).project;
  expect(projectId).toBeTruthy();
  expect(projectId).not.toBe(original.id);
  await page.evaluate((id) => (window as any).__agentRequest({ id: 7, method: "project.summary", params: {}, projectId: id }), projectId);
  await page.evaluate(() => (window as any).__agentRequest({ id: 8, method: "project.summary", params: {}, projectId: "otro" }));
  await expect.poll(async () => (await agents(page)).replies.length).toBe(2);
  const [ok, denied] = (await agents(page)).replies;
  expect(ok).toMatchObject({ id: 7, ok: true });
  expect(JSON.stringify(ok.value)).toContain(projectId);
  expect(denied).toMatchObject({ id: 8, ok: false });

  // La vista previa es una imagen real de la página, reducida a lo pedido.
  await page.evaluate(
    (id) => (window as any).__agentRequest({ id: 9, method: "project.preview", params: { maxSize: 200 }, projectId: id }),
    projectId,
  );
  await expect.poll(async () => (await agents(page)).replies.length).toBe(3);
  const preview = (await agents(page)).replies[2];
  expect(preview).toMatchObject({ id: 9, ok: true, value: { width: 200, height: 200, mimeType: "image/jpeg" } });
  expect(preview.value.data.startsWith("/9j/")).toBe(true);

  // Exportar entrega la imagen a tamaño completo para que Rust la escriba.
  await page.evaluate(
    (id) => (window as any).__agentRequest({ id: 10, method: "project.export", params: { format: "png" }, projectId: id }),
    projectId,
  );
  await expect.poll(async () => (await agents(page)).replies.length).toBe(4);
  const exported = (await agents(page)).replies[3];
  expect(exported).toMatchObject({ id: 10, ok: true, value: { width: 1080, height: 1080 } });
  expect(exported.value.data.startsWith("iVBOR")).toBe(true);

  // Edita y borra en la copia; el nombre del historial es el del permiso.
  await page.evaluate(
    (id) =>
      (window as any).__agentRequest({
        id: 11,
        method: "project.edit",
        params: {
          agent: { id: "a1", name: "Sky" },
          commands: [
            { type: "doc.set", path: ["background"], value: "#ff0000" },
            { type: "doc.set", path: ["layers"], value: [] },
          ],
        },
        projectId: id,
      }),
    projectId,
  );
  await expect.poll(async () => (await agents(page)).replies.length).toBe(5);
  expect((await agents(page)).replies[4]).toMatchObject({ id: 11, ok: true, value: { status: "applied" } });
  const copy = await page.evaluate(() => {
    const { doc, histLabels } = (window as any).__studio.useApp.getState();
    return { name: doc.name, layers: doc.layers.length, background: doc.background, last: histLabels.at(-1) };
  });
  expect(copy).toMatchObject({ layers: 0, background: "#ff0000", last: "Sky: 2 cambios" });
  expect(copy.name).toContain(`${original.name} — copia de Sky`);
  await page.evaluate(() => (window as any).__studio.useApp.getState().flush());
  await page.waitForTimeout(1500);
  expect(await stored(original.id)).toBe(before);

  // Funciones de la app (ADR 0112): importar lo que Rust leyó, un filtro como un paso del agente y un proyecto nuevo.
  const run = async (id: number, params: Record<string, unknown>) => {
    const count = (await agents(page)).replies.length;
    await page.evaluate((request) => (window as any).__agentRequest(request), {
      id,
      method: "project.run",
      params: { agent: { id: "a1", name: "Sky" }, ...params },
      projectId: (await agents(page)).project,
    });
    await expect.poll(async () => (await agents(page)).replies.length).toBe(count + 1);
    const reply = (await agents(page)).replies.at(-1);
    expect(reply, JSON.stringify(reply.value)).toMatchObject({ id, ok: true });
    return reply.value;
  };
  await run(20, { action: "archivo.importar", params: { file: "foto.png" }, fileName: "foto.png", fileData: exported.value.data });
  const image = await page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers.at(-1).id);
  expect(await run(21, { action: "imagen.filtro", params: { layerId: image, filter: "invert" } })).toMatchObject({ changed: true });
  expect(await page.evaluate(() => (window as any).__studio.useApp.getState().histLabels.at(-1))).toBe(
    "Aplica un filtro a una capa de imagen",
  );
  const made = await run(22, { action: "proyecto.nuevo", params: { name: "Del agente" } });
  await expect.poll(async () => (await agents(page)).project).toBe(made.newProjectId);
  await page.evaluate(() => (window as any).__studio.useApp.getState().flush());
  expect(await stored(original.id)).toBe(before);

  await dialog.getByRole("button", { name: "Cerrar" }).click();
  await expect(page.getByTestId("agents-indicator")).toHaveAttribute("data-sharing", "true");
  await page.getByTestId("agents-indicator").click();
  await page.evaluate(() =>
    (window as any).__agents.log.push(JSON.stringify({ at: 1_800_000_000, agent: "a1", command: "project.summary", result: "ok" })),
  );
  await expect(page.getByTestId("agents-log")).toContainText("Sky · leer el resumen del proyecto · hecho", { timeout: 10_000 });
  await dialog.getByRole("button", { name: "Pausar" }).click();
  await expect(page.getByTestId("agent-row")).toContainText("en pausa");
  await dialog.getByRole("button", { name: "Revocar" }).click();
  await expect(page.getByTestId("agent-row")).toHaveCount(0);
  // Con el original a la vista, el agente no lo alcanza.
  await page.evaluate((id) => (window as any).__studio.useApp.getState().switchTab(id), original.id);
  await expect.poll(async () => (await agents(page)).project).toBe(original.id);
  await page.evaluate(
    (id) => (window as any).__agentRequest({ id: 12, method: "project.edit", params: { commands: [] }, projectId: id }),
    original.id,
  );
  await expect.poll(async () => (await agents(page)).replies.length).toBe(9);
  expect((await agents(page)).replies[8]).toMatchObject({ id: 12, ok: false, value: "Los agentes solo trabajan sobre su copia." });
  expect(await page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers.length)).toBe(original.layers);
  expect(errors).toEqual([]);
});
