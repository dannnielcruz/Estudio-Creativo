import { expect, test } from "@playwright/test";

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
