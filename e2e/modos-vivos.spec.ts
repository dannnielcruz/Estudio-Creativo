import { expect, test } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

// "Modos vivos": saludo, tarjetas, tinte, ola de color, temas de acento, cursor, recientes con recorrido y sonidos apagados.

test("Inicio: saludo según la hora y tarjetas que se llenan con el color del modo", async ({ page }) => {
  await boot(page);
  await expect(page.getByTestId("greeting")).toContainText(/Buenos días|Buenas tardes|Buenas noches/);
  expect(await page.evaluate(() => document.documentElement.dataset.daypart)).toMatch(/manana|tarde|noche/);
  const card = page.locator('.card[data-ws="vector"]');
  await card.hover();
  await page.waitForTimeout(600);
  const r = await card.evaluate((el) => ({
    fill: getComputedStyle(el, "::before").transform,
    icon: getComputedStyle(el.querySelector(".card-icon")!).transform,
  }));
  expect(r.fill === "none" || /matrix\(1, 0, 0, 1, 0, 0\)/.test(r.fill), "el relleno ya subió").toBeTruthy();
  expect(r.icon, "el ícono crece y gira").not.toBe("none");
});

test("tinte del modo: apagado en Inicio, encendido al trabajar y desactivable", async ({ page }) => {
  await boot(page);
  const op = () => page.evaluate(() => getComputedStyle(document.querySelector(".app")!, "::after").opacity);
  expect(await op()).toBe("0");
  await createFromHome(page, "Vector");
  await page.waitForTimeout(600);
  expect(await op()).toBe("1");
  await page.getByTestId("appearance-open").click();
  await page.getByTestId("tint-toggle").click();
  await page.waitForTimeout(500);
  expect(await op()).toBe("0");
});

test("cambiar de modo lanza la ola de color desde la pestaña", async ({ page }) => {
  await boot(page);
  await createFromHome(page, "Foto");
  await page.evaluate(() => {
    (window as any).__waves = 0;
    new MutationObserver((ms) =>
      ms.forEach((m) => m.addedNodes.forEach((n) => (n as HTMLElement).classList?.contains("mode-wave") && (window as any).__waves++)),
    ).observe(document.querySelector(".app")!, { childList: true });
  });
  await page.locator('nav.switcher button[data-ws="video"]').click();
  await expect.poll(() => page.evaluate(() => (window as any).__waves)).toBeGreaterThan(0);
});

test("temas de acento: se aplican, se recuerdan y los sonidos están apagados por defecto", async ({ page }) => {
  await boot(page);
  await createFromHome(page, "Foto");
  await page.getByTestId("appearance-open").click();
  await expect(page.getByTestId("sounds-toggle")).toHaveAttribute("aria-checked", "false");
  await page.getByTestId("accent-pastel").click();
  expect(await page.evaluate(() => document.documentElement.dataset.accent)).toBe("pastel");
  const accent = () => page.evaluate(() => getComputedStyle(document.querySelector(".app")!).getPropertyValue("--accent").trim());
  const pastel = await accent();
  await page.getByTestId("accent-neon").click();
  expect(await accent()).not.toBe(pastel);
  await page.reload();
  await page.waitForFunction(() => !!(window as any).__studio);
  expect(await page.evaluate(() => document.documentElement.dataset.accent)).toBe("neon");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("estudio.appearance.v1") ?? "{}").sounds)).toBe(false);
});

test("Foto: el anillo del pincel toma el acento del modo", async ({ page }) => {
  await boot(page);
  await createFromHome(page, "Foto");
  await page.keyboard.press("b");
  const vp = page.locator(".viewport");
  const box = (await vp.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.move(box.x + box.width / 2 + 10, box.y + box.height / 2 + 6);
  const ring = page.getByTestId("brush-ring");
  await expect(ring).toBeAttached();
  const stroke = await ring.locator("circle.tone").evaluate((c) => getComputedStyle(c).stroke);
  expect(stroke).not.toBe("none");
});

test("Recientes: al pasar el cursor, recorrido por los modos que usa el proyecto", async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "estudio.recents.v1",
      JSON.stringify([
        { id: "demo1", name: "Campaña", width: 1080, height: 1080, updatedAt: Date.now(), modes: ["foto", "vector", "video"] },
      ]),
    ),
  );
  await boot(page);
  const thumb = page.getByTestId("recent-thumb").first();
  await thumb.hover();
  await expect(page.locator(".thumb-tour")).toBeVisible();
  const first = await page.locator(".thumb-tour").innerText();
  await expect
    .poll(
      async () =>
        (await page
          .locator(".thumb-tour")
          .innerText()
          .catch(() => first)) !== first,
      { timeout: 3000 },
    )
    .toBeTruthy();
});
