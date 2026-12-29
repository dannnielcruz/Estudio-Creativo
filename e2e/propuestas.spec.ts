import { expect, test } from "@playwright/test";
import { addRectLayer, app, boot, createFromHome, DOC } from "./helpers";

const COMMANDS = "/@fs" + new URL("../packages/commands/src/index.ts", import.meta.url).pathname;

test("revisar una propuesta firmada, aplicarla y deshacerla", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  await addRectLayer(page);

  // El agente: genera su clave y prepara la propuesta sobre una copia del proyecto.
  const made = await page.evaluate(
    async ({ DOC, COMMANDS }) => {
      const D: any = await import(/* @vite-ignore */ DOC);
      const C: any = await import(/* @vite-ignore */ COMMANDS);
      const pair = (await crypto.subtle.generateKey("Ed25519", true, ["sign"])) as CryptoKeyPair;
      const publicKey = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
      const secretKey = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey)).slice(-32);
      const doc = (window as any).__studio.useApp.getState().doc;
      const bytes = await C.writeProposal({
        id: "propuesta-e2e",
        appVersion: "0.1.7",
        authorId: await C.signerId(publicKey),
        doc,
        secretKey,
        commands: [{ type: "layer.rename", layerId: doc.layers[0].id, name: "Fondo" }],
      });
      return { key: D.bytesToBase64(publicKey), file: D.bytesToBase64(bytes), was: doc.layers[0].name };
    },
    { DOC, COMMANDS },
  );
  const layerName = () => page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers[0].name);
  const open = async () => {
    await page.keyboard.press("Control+k");
    await page.keyboard.type("propuestas de agentes");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("proposal-dialog")).toBeVisible();
  };
  const choose = async () => {
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Abrir propuesta…" }).click();
    await (
      await chooser
    ).setFiles({ name: "sky.estudio-propuesta", mimeType: "application/zip", buffer: Buffer.from(made.file, "base64") });
  };

  await open();
  const dialog = page.getByTestId("proposal-dialog");
  await expect(dialog.getByRole("button", { name: "Abrir propuesta…" })).toBeDisabled();
  await dialog.getByLabel("Nombre del firmante").fill("Sky");
  await dialog.getByLabel("Clave de firma").fill(made.key);
  await dialog.getByRole("button", { name: "Confiar" }).click();
  await choose();
  await expect(page.getByTestId("proposal-review")).toContainText(`Cambiar el nombre de «${made.was}» a «Fondo»`);
  await expect(dialog.getByAltText("Después")).toBeVisible();
  expect(await layerName()).toBe(made.was);

  await dialog.getByRole("button", { name: "Aplicar" }).click();
  await expect(dialog).toHaveCount(0);
  expect(await layerName()).toBe("Fondo");
  await page.keyboard.press("Control+z");
  expect(await layerName()).toBe(made.was);
  expect((await app(page)).layers).toBe(1);

  // Quien ya no está en la lista no puede proponer nada.
  await open();
  await dialog.getByRole("button", { name: "Quitar" }).click();
  await expect(page.getByTestId("signer-row")).toHaveCount(0);
  expect(errors).toEqual([]);
});
