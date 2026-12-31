import { expect, test, type Page } from "@playwright/test";
import { boot, DOC, createFromHome, switchTo } from "./helpers";

// Pizarra (ADR 0094): lienzo sin bordes con notas, formas, conectores y trazos.
const items = (page: Page) => page.evaluate(() => (window as any).__studio.useApp.getState().doc.board?.items ?? []);

async function open(page: Page) {
  await createFromHome(page);
  await switchTo(page, "UI / Web");
  await page.locator('[data-mode="board"]').click();
  await expect(page.getByTestId("board")).toBeVisible();
}

test("Pizarra: notas, conectores, dibujo, mover, deshacer, guardar y exportar", async ({ page }) => {
  const errors = await boot(page);
  await open(page);
  const vp = (await page.getByTestId("board-viewport").boundingBox())!;
  const at = (x: number, y: number) => [vp.x + x, vp.y + y] as const;

  await page.locator('[data-board-tool="note"]').click();
  await page.mouse.click(...at(200, 200));
  await page.getByTestId("board-edit").fill("Idea uno");
  await page.locator('[data-board-tool="rect"]').click();
  await page.mouse.move(...at(500, 150));
  await page.mouse.down();
  await page.mouse.move(...at(680, 270), { steps: 4 });
  await page.mouse.up();
  await page.keyboard.type("Paso dos");
  await page.keyboard.press("Escape");

  await page.locator('[data-board-tool="link"]').click();
  await page.mouse.move(...at(200, 200));
  await page.mouse.down();
  await page.mouse.move(...at(590, 210), { steps: 6 });
  await page.mouse.up();
  await page.locator('[data-board-tool="draw"]').click();
  await page.mouse.move(...at(200, 420));
  await page.mouse.down();
  await page.mouse.move(...at(320, 460), { steps: 8 });
  await page.mouse.up();

  let list = await items(page);
  expect(list.map((i: any) => i.type)).toEqual(["note", "rect", "link", "draw"]);
  expect(list[0].text).toBe("Idea uno");
  expect(list[1].text).toBe("Paso dos");
  expect(list[2].from).toEqual({ id: list[0].id });
  expect(list[2].to).toEqual({ id: list[1].id });
  await page.screenshot({ path: "test-results/pizarra.png" });

  // Mover la nota: el conector sigue pegado. Ctrl+Z la devuelve.
  await page.locator('[data-board-tool="select"]').click();
  const before = list[0].x,
    beforeY = list[0].y;
  await page.mouse.move(...at(150, 150));
  await page.mouse.down();
  await page.mouse.move(...at(150, 330), { steps: 5 });
  await page.mouse.up();
  list = await items(page);
  expect(list[0].y).toBe(beforeY + 180);
  await page.keyboard.press("Control+z");
  list = await items(page);
  expect(list[0].x).toBe(before);
  expect(list[0].y).toBe(beforeY);

  // La rueda mueve la vista; con Ctrl acerca.
  await page.mouse.move(...at(400, 400));
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -100);
  await page.keyboard.up("Control");
  await expect(page.getByTestId("board-zoom")).not.toHaveText("100%");
  await page.getByTestId("board-fit").click();

  const dl = page.waitForEvent("download");
  await page.getByTestId("board-export").click();
  expect((await dl).suggestedFilename()).toContain("pizarra.png");

  const back = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const d = (window as any).__studio.useApp.getState().doc;
    return D.validateDocument(JSON.parse(JSON.stringify(d)), D.FILE_VERSION).board.items.length;
  }, DOC);
  expect(back).toBe(4);

  // Borrar un elemento se lleva su conector.
  await page.evaluate(async () => {
    const d = (window as any).__studio.useApp.getState().doc;
    (await import(/* @vite-ignore */ "/src/board/boardStore.ts")).useBoard.getState().set({ sel: [d.board.items[1].id] });
  });
  await page.getByTestId("board-delete").click();
  expect((await items(page)).map((i: any) => i.type)).toEqual(["note", "draw"]);
  expect(errors).toEqual([]);
});

test.describe("tablet vertical", () => {
  test.use({ viewport: { width: 1048, height: 1646 }, hasTouch: true });
  test("Pizarra: se puede crear una nota con el dedo y los botones caben", async ({ page }) => {
    const errors = await boot(page);
    await page.goto("/?tablet=1");
    await page.waitForFunction(() => !!(window as any).__studio);
    await open(page);
    await page.locator('[data-board-tool="note"]').tap();
    await page.getByTestId("board-viewport").tap({ position: { x: 300, y: 300 } });
    await page.getByTestId("board-edit").fill("Con el dedo");
    expect((await items(page))[0].text).toBe("Con el dedo");
    // En vertical los colores y acciones van en la hoja inferior.
    await page.getByTestId("sheet-grip").tap();
    await expect(page.getByTestId("board-export")).toBeInViewport();
    await page.screenshot({ path: "test-results/pizarra-tablet.png" });
    expect(errors).toEqual([]);
  });
});
