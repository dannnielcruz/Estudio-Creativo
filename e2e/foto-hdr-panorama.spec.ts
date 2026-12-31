import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

async function boot(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  return errors;
}

/** Fotos pintadas en la página: la misma escena con otra exposición (`hdr`) o mirando hacia otro lado (`pano`). */
const shots = (page: Page, kind: "hdr" | "pano", values: number[]) =>
  page.evaluate(
    ([kind, values]) => {
      const noise = (x: number, y: number, cell: number) => {
        const n = Math.sin(Math.floor(x / cell) * 127.1 + Math.floor(y / cell) * 311.7) * 43758.5453;
        return n - Math.floor(n);
      };
      const scene = (x: number, y: number) => 0.55 * noise(x, y, 23) + 0.3 * noise(x + 900, y + 40, 9) + 0.15 * noise(x, y, 61);
      return (values as number[]).map((v) => {
        const c = document.createElement("canvas");
        c.width = 480;
        c.height = 360;
        const g = c.getContext("2d")!,
          img = g.createImageData(480, 360),
          f = 520;
        for (let y = 0; y < 360; y++)
          for (let x = 0; x < 480; x++) {
            let l: number;
            if (kind === "hdr") l = Math.min(1, Math.pow(scene(x, y) * (x < 240 ? 0.08 : 1.6) * 2 ** v, 1 / 2.2));
            else {
              const a = (v * Math.PI) / 180,
                rx = x + 0.5 - 240,
                ry = y + 0.5 - 180;
              const dx = rx * Math.cos(a) + f * Math.sin(a),
                dz = -rx * Math.sin(a) + f * Math.cos(a);
              l = scene(Math.atan2(dx, dz) * 700 + 3000, Math.atan2(ry, Math.hypot(dx, dz)) * 700 + 3000) * 0.85;
            }
            img.data.set([l * 255, l * 245, l * 230, 255], (y * 480 + x) * 4);
          }
        g.putImageData(img, 0, 0);
        return c.toDataURL("image/png").split(",")[1];
      });
    },
    [kind, values] as const,
  );

async function merge(page: Page, command: string, images: string[]) {
  await page.keyboard.press("Control+k");
  await page.keyboard.type(command);
  await page.keyboard.press("Enter");
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByTestId("merge-pick").click()]);
  await chooser.setFiles(
    images.map((b64, i) => ({ name: `toma-${i + 1}.png`, mimeType: "image/png", buffer: Buffer.from(b64, "base64") })),
  );
  await expect(page.getByTestId("merge-count")).toHaveText(`${images.length} fotos`);
  await page.getByTestId("photo-dialog-ok").click();
}

const result = (page: Page) =>
  page.evaluate(() => {
    const doc = (window as any).__studio.useApp.getState().doc;
    const layer = doc.layers.find((l: any) => l.kind === "raster");
    return {
      width: doc.width,
      height: doc.height,
      name: doc.name,
      bits: atob(doc.assets[layer.assetId].src.split(",")[1].slice(0, 36)).charCodeAt(24),
    };
  });

test("HDR: tres exposiciones se funden en una foto de 16 bits en Revelado", async ({ page }) => {
  const errors = await boot(page);
  await merge(page, "unir en hdr", await shots(page, "hdr", [-2.5, 0, 2.5]));
  await expect(page.getByTestId("reveal-deep-export")).toBeVisible({ timeout: 40_000 });
  expect(await result(page)).toMatchObject({ width: 480, height: 360, bits: 16, name: "toma-1 HDR" });
  const [dl] = await Promise.all([
    page.waitForEvent("download"),
    page
      .getByTestId("reveal-deep-export")
      .click()
      .then(async () => {
        await page.getByTestId("deep-format").selectOption("png");
        await page.getByTestId("photo-dialog-ok").click();
      }),
  ]);
  const png = readFileSync((await dl.path())!);
  expect([png[24], png.readUInt32BE(16)]).toEqual([16, 480]);
  expect(errors).toEqual([]);
});

test("Panorama: tres tomas giradas se unen en una foto ancha", async ({ page }) => {
  const errors = await boot(page);
  await merge(page, "crear panorama", await shots(page, "pano", [-28, 0, 28]));
  await expect(page.getByTestId("reveal-deep-export")).toBeVisible({ timeout: 50_000 });
  const r = await result(page);
  expect(r.bits).toBe(16);
  expect(r.width).toBeGreaterThan(850);
  expect(r.height).toBeGreaterThan(280);
  expect(errors).toEqual([]);
});

test("Panorama: avisa si las fotos no tienen nada en común", async ({ page }) => {
  await boot(page);
  await merge(page, "crear panorama", await shots(page, "pano", [0, 170]));
  await expect(page.getByTestId("merge-error")).toContainText("en común", { timeout: 40_000 });
});
