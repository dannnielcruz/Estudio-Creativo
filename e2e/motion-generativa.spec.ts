import { expect, test } from "@playwright/test";
import { DOC, boot } from "./helpers";

test("Motion: forma generativa que se anima y se puede ajustar", async ({ page }) => {
  const errors = await boot(page);
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    await (window as any).__studio.useApp.getState().openDocument(D.createDocument({ width: 640, height: 360 }), "motion");
  }, DOC);
  const layer = () =>
    page.evaluate(() => {
      const l = (window as any).__studio.useApp.getState().doc.layers.find((x: any) => x.generator);
      return l ? { g: l.generator, n: l.subpaths.length } : null;
    });

  await page.getByRole("button", { name: "Formas generativas" }).click();
  await page.getByTestId("generator-add").selectOption("anillos");
  expect((await layer())!.n).toBe(7);
  await page.getByTestId("generator-a").locator("input").fill("3");
  await page.getByTestId("generator-a").locator("input").press("Enter");
  await page.getByTestId("generator-speed").locator("input").fill("1");
  await page.getByTestId("generator-speed").locator("input").press("Enter");
  expect(await layer()).toMatchObject({ n: 3, g: { kind: "anillos", a: 3, speed: 1 } });

  // La vista cambia al avanzar el tiempo.
  const shot = () => page.evaluate(() => (document.querySelector(".ws-motion canvas") as HTMLCanvasElement).toDataURL());
  const before = await shot();
  await page.evaluate(async () => {
    const M: any = await import(/* @vite-ignore */ "/src/motion/motionStore.ts");
    M.useMotion.setState({ t: 0.3 });
  });
  await expect.poll(shot).not.toBe(before);
  expect(errors).toEqual([]);
});
