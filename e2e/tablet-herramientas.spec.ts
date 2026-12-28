import { expect, test, type Page } from "@playwright/test";
import { createFromHome, switchTo } from "./helpers";

/** En la tablet los paneles de todos los modos están a la vista; solo se ocultan a petición y siempre se pueden recuperar. */
const ANDROID = "Mozilla/5.0 (Linux; Android 14; SM-X916B) AppleWebKit/537.36 Chrome/130 Safari/537.36";
test.use({ viewport: { width: 1480, height: 924 } });

const open = async (page: Page, space: string, url = "/?tablet=1") => {
  await page.goto(url);
  await page.waitForFunction(() => !!(window as any).__studio);
  await createFromHome(page, space);
};
const panelButton = (page: Page) => page.getByRole("button", { name: "Mostrar u ocultar panel derecho" });

const MODES: [string, string[]][] = [
  ["Foto", [".ws-photo .sidepanel"]],
  ["Vector", [".ws-vector .sidepanel"]],
  ["Revelado", [".reveal-side"]],
  ["Video", [".vid-left", ".vid-right"]],
  ["Motion", [".ws-motion .sidepanel"]],
  ["UI / Web", [".ui-left", ".ui-right .sidepanel"]],
  ["Contenido", [".ct-left", ".ct-right"]],
  ["Marca", [".ws-brand .sidepanel"]],
];

for (const [name, viewport] of [
  ["horizontal", { width: 1480, height: 924 }],
  ["vertical", { width: 924, height: 1480 }],
] as const) {
  test(`Tablet ${name}: cada modo tiene sus paneles y menús a la vista, sin tapar el lienzo`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await open(page, "Foto");
    for (const [space, panels] of MODES) {
      await switchTo(page, space);
      await page.waitForTimeout(700); // entrada del espacio: los paneles llegan deslizándose
      for (const sel of panels) await expect(page.locator(sel), `${space} ${sel}`).toBeInViewport({ ratio: 0.9 });
      await expect(page.locator(".mode-menus")).toBeVisible();
      // Lo que queda junto a los paneles (lienzo y línea de tiempo) conserva un tamaño útil y no queda debajo de ellos.
      const boxes = await page.locator(".ws .ws-body").evaluate((body) =>
        [...body.children].map((c) => {
          const r = c.getBoundingClientRect();
          return { panel: c.matches(".sidepanel,.ui-right"), tool: c.matches(".toolbar"), x: r.x, y: r.y, w: r.width, h: r.height };
        }),
      );
      const center = boxes.find((b) => !b.panel && !b.tool)!;
      expect(center.w, space).toBeGreaterThan(600);
      expect(center.h, space).toBeGreaterThan(400);
      for (const p of boxes.filter((b) => b.panel)) {
        const overlapX = Math.min(p.x + p.w, center.x + center.w) - Math.max(p.x, center.x);
        const overlapY = Math.min(p.y + p.h, center.y + center.h) - Math.max(p.y, center.y);
        expect(Math.min(overlapX, overlapY), space).toBeLessThanOrEqual(1);
      }
    }
  });
}

test("Tablet en Foto: Capas e Historial a la vista sin desplazar", async ({ page }) => {
  await open(page, "Foto");
  for (const title of ["Capas", "Historial"]) await expect(page.locator(".ws-photo .side-toggle", { hasText: title })).toBeInViewport();
});

test("Tablet: ocultar los paneles es voluntario y una pestaña con nombre los devuelve", async ({ page }) => {
  await open(page, "Video");
  await panelButton(page).click();
  await expect(page.locator(".vid-left")).toBeHidden();
  await expect(page.locator(".vid-right")).toBeHidden();
  await expect(page.getByTestId("panel-restore-left")).toHaveText("Medios");
  await page.getByTestId("panel-restore").click();
  await expect(page.locator(".vid-left")).toBeInViewport();
  await expect(page.locator(".panel-handle")).toHaveCount(0);
});

test.describe("DeX (Android con la interfaz de escritorio)", () => {
  test.use({ userAgent: ANDROID });
  test("con el panel oculto queda una pestaña para recuperarlo", async ({ page }) => {
    await open(page, "Revelado", "/");
    await panelButton(page).click();
    await expect(page.locator(".reveal-side")).toBeHidden();
    await page.getByTestId("panel-restore").click();
    await expect(page.locator(".reveal-side")).toBeVisible();
  });
});
