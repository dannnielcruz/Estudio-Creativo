import { expect, test, type Page } from "@playwright/test";
import { addRectLayer, boot, createFromHome } from "./helpers";
import { readFile } from "node:fs/promises";

async function run(page: Page, simulateWebKit: boolean) {
  if (simulateWebKit)
    // WKWebView no sabe codificar WebP con toBlob: devuelve PNG. La app debe caer al codificador WebAssembly.
    await page.addInitScript(() => {
      const orig = HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob = function (cb, type, q) {
        return orig.call(this, cb, type === "image/webp" ? "image/png" : type, q);
      };
    });
  {
    const errors = await boot(page);
    await createFromHome(page, "Foto");
    await addRectLayer(page);
    const sizes: number[] = [];
    for (const q of [95, 20]) {
      await page.getByRole("button", { name: "Exportar" }).click();
      await page.getByTestId("export-web").click();
      await page.getByTestId("web-format").selectOption("webp");
      await page.getByTestId("web-quality").fill(String(q));
      await page.getByTestId("web-scale").fill("50");
      await expect(page.getByTestId("web-size")).toContainText("×");
      const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("photo-dialog-ok").click()]);
      expect(download.suggestedFilename()).toMatch(/@50%\.webp$/);
      const buf = await readFile((await download.path())!);
      expect(buf.subarray(0, 4).toString("ascii")).toBe("RIFF");
      expect(buf.subarray(8, 12).toString("ascii")).toBe("WEBP");
      sizes.push(buf.length);
    }
    expect(sizes[1]).toBeLessThanOrEqual(sizes[0]);
    expect(errors).toEqual([]);
  }
}

test.describe("Exportar para web", () => {
  test("WebP con calidad y escala: el archivo es WebP real, del tamaño pedido y menor con menos calidad", async ({ page }) => {
    await run(page, false);
  });
  test("si el sistema no codifica WebP (WKWebView) usa el codificador WebAssembly", async ({ page }) => {
    await run(page, true);
  });
  test("AVIF: el archivo es AVIF real", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Foto");
    await addRectLayer(page);
    await page.getByRole("button", { name: "Exportar" }).click();
    await page.getByTestId("export-web").click();
    await page.getByTestId("web-format").selectOption("avif");
    await page.getByTestId("web-scale").fill("25");
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("photo-dialog-ok").click()]);
    expect(download.suggestedFilename()).toMatch(/\.avif$/);
    const buf = await readFile((await download.path())!);
    expect(buf.subarray(4, 12).toString("ascii")).toBe("ftypavif");
    expect(errors).toEqual([]);
  });
});
