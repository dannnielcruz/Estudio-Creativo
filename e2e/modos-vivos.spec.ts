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

test("Aurora constante y tinte sutil: el fondo no cambia con el modo, menús y botones sí (y se desactiva)", async ({ page }) => {
  await boot(page);
  await createFromHome(page, "Foto");
  await page.waitForTimeout(600);
  const aurora = () => page.evaluate(() => getComputedStyle(document.querySelector(".app")!, "::after").backgroundImage);
  // El cristal de la barra se pinta en su ::before (material.css).
  const bar = () => page.evaluate(() => getComputedStyle(document.querySelector(".topbar")!, "::before").backgroundColor);
  const accent = () => page.evaluate(() => getComputedStyle(document.querySelector(".app")!).getPropertyValue("--accent").trim());
  const a1 = await aurora(),
    b1 = await bar(),
    c1 = await accent();
  await page.locator('nav.switcher button[data-ws="video"]').click();
  await page.waitForTimeout(700);
  expect(await aurora(), "la aurora es la misma en todos los modos").toBe(a1);
  expect(await bar(), "la barra toma un tinte distinto del modo").not.toBe(b1);
  expect(await accent()).not.toBe(c1);
  await page.getByTestId("appearance-open").click();
  await page.getByTestId("tint-toggle").click();
  await page.waitForTimeout(700);
  const off = await bar();
  await page.locator('nav.switcher button[data-ws="foto"]').click();
  await page.waitForTimeout(700);
  expect(await bar(), "sin tinte, la barra es igual en todos los modos").toBe(off);
});

test("cambiar de modo interpola el acento sin saltos ni elementos extra", async ({ page }) => {
  await boot(page);
  await createFromHome(page, "Foto");
  await page.waitForTimeout(600);
  const samples = await page.evaluate(async () => {
    const app = document.querySelector(".app") as HTMLElement;
    const out: string[] = [];
    (document.querySelector('nav.switcher button[data-ws="video"]') as HTMLElement).click();
    for (let i = 0; i < 8; i++) {
      out.push(getComputedStyle(app).getPropertyValue("--accent").trim());
      await new Promise((r) => setTimeout(r, 60));
    }
    return { out, extra: document.querySelectorAll(".mode-wave").length };
  });
  expect(samples.extra).toBe(0);
  expect(new Set(samples.out).size, "hay colores intermedios (transición, no corte)").toBeGreaterThan(2);
});

test("temas de acento: se aplican, se recuerdan y los sonidos están apagados por defecto", async ({ page }) => {
  await boot(page);
  await createFromHome(page, "Foto");
  await page.getByTestId("appearance-open").click();
  await expect(page.getByTestId("sounds-toggle")).toHaveAttribute("aria-checked", "false");
  await page.getByTestId("accent-pastel").click();
  expect(await page.evaluate(() => document.documentElement.dataset.accent)).toBe("pastel");
  const accent = () => page.evaluate(() => getComputedStyle(document.querySelector(".app")!).getPropertyValue("--accent").trim());
  await page.waitForTimeout(600); // el acento se interpola ~360 ms
  const pastel = await accent();
  await page.getByTestId("accent-neon").click();
  await page.waitForTimeout(600);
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
