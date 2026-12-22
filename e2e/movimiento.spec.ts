import { expect, test } from "@playwright/test";
import { boot } from "./helpers";

const motion = () => document.documentElement.dataset.motion;

test("reducir movimiento: interruptor propio, se recuerda y respeta el del sistema", async ({ page }) => {
  await page.goto("/");
  expect(await page.evaluate(motion)).toBe("full");
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--spring-snappy"))).toContain("linear(");

  await page.getByTestId("appearance-open").click();
  await page.getByTestId("motion-toggle").click();
  expect(await page.evaluate(motion)).toBe("reduced");
  await page.reload();
  expect(await page.evaluate(motion)).toBe("reduced");

  await page.getByTestId("appearance-open").click();
  await page.getByTestId("motion-toggle").click();
  expect(await page.evaluate(motion)).toBe("full");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(() => page.evaluate(motion)).toBe("reduced");
});

test("buscador: no pierde letras mientras crece y al cerrarse no estorba", async ({ page }) => {
  await boot(page);
  await expect(page.locator("header.topbar")).toBeVisible();
  await page.keyboard.press("Control+k");
  await page.keyboard.type("quitar fondo", { delay: 0 });
  await expect(page.getByTestId("palette-input")).toHaveValue("quitar fondo");
  await page.keyboard.press("Escape");
  // Durante la salida ya no es un diálogo ni recibe clics.
  await expect(page.getByRole("dialog", { name: "Buscador" })).toHaveCount(0);
  await page.getByTestId("appearance-open").click();
  await expect(page.getByRole("dialog", { name: "Apariencia" })).toBeVisible();
  await expect(page.getByTestId("palette")).toHaveCount(0);
  await page.keyboard.press("Control+k");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+k");
  await page.keyboard.type("a");
  await expect(page.getByTestId("palette-input")).toHaveValue("a");
});

test("globos: un toque no los muestra, ni salen sobre el panel abierto, y caben junto al borde", async ({ page }) => {
  await boot(page);
  const button = page.getByTestId("appearance-open");
  const touch = (type: string) => button.dispatchEvent(type, { pointerType: "touch", buttons: 1, bubbles: true });
  await touch("pointerover");
  await page.waitForTimeout(700);
  await expect(page.locator(".tip.show")).toHaveCount(0);

  await button.hover();
  await expect(page.locator(".tip.show")).toBeVisible();
  const box = (await page.locator(".tip.show").boundingBox())!;
  expect(box.width).toBeGreaterThan(200);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);

  await button.click();
  await page.mouse.move(0, 400);
  await button.hover();
  await page.waitForTimeout(700);
  await expect(page.locator(".tip.show")).toHaveCount(0);
});
