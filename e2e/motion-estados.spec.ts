import { expect, test } from "@playwright/test";
import { boot, createFromHome, DOC, switchTo } from "./helpers";

// Máquina de estados de Motion (ADR 0095): tramos de la composición que cambian con clic, cursor o al terminar.
test("Motion: estados que cambian al hacer clic y al terminar, guardados en el proyecto", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page);
  await switchTo(page, "Motion");
  await page.locator('[data-act="add-rect"]').click();
  await page.getByRole("button", { name: "Estados" }).click();
  await page.locator('[data-act="add-state"]').click();
  await page.locator('[data-act="add-state"]').click();
  const cards = page.getByTestId("motion-state");
  await expect(cards).toHaveCount(2);
  await cards.nth(0).getByLabel("Repetir").check();
  await cards.nth(0).getByTestId("state-on-click").selectOption({ label: "Ir a Estado 2" });
  await cards.nth(1).getByTestId("state-on-end").selectOption({ label: "Ir a Estado 1" });

  await page.locator('[data-act="test-states"]').click();
  const current = page.getByTestId("state-current");
  await expect(current).toHaveText("Estado 1");
  await page.getByTestId("states-canvas").click();
  await expect(current).toHaveText("Estado 2");
  await expect(current).toHaveText("Estado 1", { timeout: 4000 });
  await page.screenshot({ path: "test-results/motion-estados.png" });
  await page.locator('[data-act="close-states"]').click();
  await expect(page.getByTestId("states-player")).toHaveCount(0);

  const back = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const d = (window as any).__studio.useApp.getState().doc;
    const v = D.validateDocument(JSON.parse(JSON.stringify(d)), D.FILE_VERSION);
    const comp = D.activeComp(D.getMotion(v));
    const lottie = D.exportLottie ? D.exportLottie(v, comp) : null;
    return {
      states: comp.states.map((s: any) => [s.name, s.loop, Object.keys(s.on)]),
      markers: lottie?.json.markers.map((m: any) => m.cm),
    };
  }, DOC);
  expect(back.states).toEqual([
    ["Estado 1", true, ["click"]],
    ["Estado 2", false, ["end"]],
  ]);
  if (back.markers) expect(back.markers).toEqual(["Estado 1", "Estado 2"]);

  // Quitar un estado quita las transiciones que iban a él.
  await cards.nth(1).getByTitle("Quitar estado").click();
  await expect(cards).toHaveCount(1);
  await expect(cards.nth(0).getByTestId("state-on-click")).toHaveValue("");
  expect(errors).toEqual([]);
});
