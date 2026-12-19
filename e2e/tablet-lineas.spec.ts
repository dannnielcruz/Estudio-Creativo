import { expect, test } from "@playwright/test";
import { createFromHome } from "./helpers";

test.use({ viewport: { width: 1480, height: 924 } });

const fire = (page: import("@playwright/test").Page, sel: string, type: string, o: Record<string, unknown>) =>
  page.evaluate(
    ([s, t, init]) => {
      document
        .querySelector(s as string)!
        .dispatchEvent(new PointerEvent(t as string, { bubbles: true, cancelable: true, isPrimary: true, ...(init as object) }));
    },
    [sel, type, o] as const,
  );

test("Tablet: pellizco en la línea de tiempo de Video cambia el zoom", async ({ page }) => {
  await page.goto("/?tablet=1");
  await page.waitForFunction(() => !!(window as any).__studio);
  await createFromHome(page, "Video");
  const pps = () => page.evaluate(() => (window as any).__video.useVideo.getState().pps);
  const box = (await page.locator(".tl-scroll").boundingBox())!;
  const cx = box.x + 600,
    cy = box.y + 120;
  const t = (id: number, x: number) => ({
    pointerId: id,
    pointerType: "touch",
    clientX: x,
    clientY: cy,
    button: 0,
    buttons: 1,
    width: 20,
    height: 20,
  });
  const p0 = await pps();
  await fire(page, ".tl-scroll", "pointerdown", t(1, cx - 50));
  await fire(page, ".tl-scroll", "pointerdown", t(2, cx + 50));
  await fire(page, ".tl-scroll", "pointermove", t(2, cx + 150));
  await fire(page, ".tl-scroll", "pointerup", t(2, cx + 150));
  await fire(page, ".tl-scroll", "pointerup", t(1, cx - 50));
  const p1 = await pps();
  expect(p1).toBeGreaterThan(p0 * 1.5);
});
