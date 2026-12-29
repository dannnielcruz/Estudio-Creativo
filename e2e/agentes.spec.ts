import { expect, test } from "@playwright/test";
import { installTauriMock } from "./tauri-mock";
import { addRectLayer, boot, createFromHome } from "./helpers";

const agents = (page: import("@playwright/test").Page) => page.evaluate(() => (window as any).__agents);

test("dar permiso de lectura a un agente, contestarle, pausarlo y revocarlo", async ({ page }) => {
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
  await dialog.getByRole("button", { name: /Permitir leer/ }).click();
  await expect(page.getByTestId("agent-row")).toContainText("Este proyecto");
  await expect(page.getByTestId("agents-config")).toContainText("--agent");

  // Una petición del canal sobre el proyecto abierto se contesta con su resumen; sobre otro, no.
  const projectId = (await agents(page)).project;
  expect(projectId).toBeTruthy();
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
  expect(errors).toEqual([]);
});
