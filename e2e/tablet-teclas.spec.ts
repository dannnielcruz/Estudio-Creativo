import { expect, test, type Page } from "@playwright/test";
import { addRectLayer, createFromHome, switchTo } from "./helpers";

/** Tablet sin teclado: lo que en escritorio pide Mayús, Alt, Ctrl, clic secundario o el cursor tiene su botón o gesto. */
test.use({ viewport: { width: 1480, height: 924 }, hasTouch: true });

const tablet = async (page: Page, space: string) => {
  await page.goto("/?tablet=1");
  await page.waitForFunction(() => !!(window as any).__studio);
  await createFromHome(page, space);
};
const app = <T>(page: Page, fn: string) =>
  page.evaluate(`(() => { const s = window.__studio.useApp.getState(); return ${fn}; })()`) as Promise<T>;
const center = async (page: Page) => {
  const r = (await page.locator(".viewport").boundingBox())!;
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
};
const drag = async (page: Page, x: number, y: number, dx: number, dy: number) => {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 4 });
  await page.mouse.up();
};

test("Tablet: el nombre del proyecto se cambia desde la barra", async ({ page }) => {
  await tablet(page, "Foto");
  await page.getByTestId("rename-project").tap();
  await page.getByRole("dialog", { name: "Nombre del proyecto" }).locator("input").fill("Mi cartel");
  await page.getByRole("dialog", { name: "Nombre del proyecto" }).getByRole("button", { name: "Guardar", exact: true }).tap();
  expect(await app<string>(page, "s.doc.name")).toBe("Mi cartel");
});

test("Tablet: «Elegir origen» fija el punto del Sello sin teclado y lo muestra", async ({ page }) => {
  await tablet(page, "Foto");
  await app(page, 's.setTool("clone")');
  const c = await center(page);
  await page.getByTestId("mod-source").tap();
  await page.mouse.click(c.x - 60, c.y);
  await expect(page.getByTestId("clone-source")).toBeVisible();
  await expect(page.getByTestId("mod-source")).toHaveAttribute("aria-pressed", "false");
});

test("Tablet: «Sumar» y «Restar» combinan selecciones sin Mayús ni Alt", async ({ page }) => {
  await tablet(page, "Foto");
  await app(page, 's.setTool("marquee")');
  const c = await center(page);
  await drag(page, c.x - 150, c.y - 100, 80, 80);
  const one = await app<number>(page, "s.selection.width");
  await page.getByTestId("mod-add").tap();
  await drag(page, c.x + 40, c.y - 100, 80, 80);
  expect(await app<number>(page, "s.selection.width")).toBeGreaterThan(one * 2);
  await page.getByTestId("mod-add").tap();
  await page.getByTestId("mod-subtract").tap();
  await drag(page, c.x + 20, c.y - 130, 140, 140);
  expect(await app<number>(page, "s.selection.width")).toBeLessThan(one * 1.5);
});

test("Tablet: pulsación larga en una capa abre su menú", async ({ page }) => {
  await tablet(page, "Foto");
  await addRectLayer(page);
  // Chrome en Android entrega la pulsación larga como `contextmenu` de tipo «touch».
  await page
    .locator(".ws .layers li")
    .first()
    .evaluate((el) => {
      const r = el.getBoundingClientRect();
      const o = { pointerType: "touch", clientX: r.x + 20, clientY: r.y + 10, bubbles: true, cancelable: true };
      el.dispatchEvent(new PointerEvent("contextmenu", o));
    });
  await expect(page.getByTestId("ctx-dup")).toBeVisible();
});

test("Tablet: cada modo ofrece sus teclas y escritorio ninguna", async ({ page }) => {
  await tablet(page, "Foto");
  for (const [space, id] of [
    ["Vector", "mod-add"],
    ["Revelado", "mod-stack"],
    ["Video", "mod-add"],
    ["Motion", "mod-straight"],
    ["UI", "mod-deep"],
  ]) {
    await switchTo(page, space!);
    await expect(page.getByTestId(id!)).toBeVisible();
  }
  await page.goto("/");
  await page.waitForFunction(() => !!(window as any).__studio);
  await createFromHome(page, "Vector");
  await expect(page.getByTestId("mod-bar")).toHaveCount(0);
  await expect(page.getByTestId("rename-project")).toHaveCount(0);
});
