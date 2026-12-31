import { expect, test, type Page } from "@playwright/test";
import { createFromHome } from "./helpers";

/* Tamaño de la interfaz y alto contraste: en todos los modos, en escritorio y en tablet, nada queda fuera ni encimado. */
const ANDROID = "Mozilla/5.0 (Linux; Android 14; SM-X916B) AppleWebKit/537.36 Chrome/130 Safari/537.36";
const SHOTS = process.env.CAPTURAS;
const MODES = ["Foto", "Dibujo", "Vector", "Revelado", "Video", "Motion", "UI", "Contenido", "Marca"];

const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
};

/** Controles que se salen de la ventana o de una caja que no se desplaza, o que otra cosa tapa. */
const problems = (page: Page) =>
  page.evaluate(() => {
    const out: string[] = [];
    const W = window.innerWidth,
      H = window.innerHeight;
    const name = (e: Element) =>
      `${e.tagName.toLowerCase()}.${String(e.getAttribute("class") ?? "").split(" ")[0]}[${e.getAttribute("data-testid") ?? e.getAttribute("aria-label") ?? e.textContent?.trim().slice(0, 24)}]`;
    for (const e of document.querySelectorAll<HTMLElement>(
      ".topbar, .optionsbar, .toolbar, .sidepanel, .ui-right, .bsheet, .statusbar, .photo-menus",
    )) {
      const r = e.getBoundingClientRect();
      // Las columnas de paneles sangran 12 px dentro del margen para que no se corten sus sombras.
      const m = e.classList.contains("sidepanel") ? 13 : 1;
      if (
        r.width &&
        r.height &&
        getComputedStyle(e).visibility !== "hidden" &&
        !e.closest("[inert]") &&
        (r.left < -m || r.right > W + m || r.top < -m || r.bottom > H + m)
      )
        out.push(
          `${name(e)} fuera de la ventana: ${Math.round(r.left)},${Math.round(r.top)} → ${Math.round(r.right)},${Math.round(r.bottom)} de ${W}×${H}`,
        );
    }
    for (const e of document.querySelectorAll<HTMLElement>(
      ".topbar button, .optionsbar button, .toolbar button, .sidepanel button, .ui-right button, .photo-menus button",
    )) {
      const r = e.getBoundingClientRect(),
        cs = getComputedStyle(e);
      if (
        !r.width ||
        !r.height ||
        cs.visibility === "hidden" ||
        cs.opacity === "0" ||
        e.closest("[inert],[hidden],[aria-hidden='true'],[data-ghost]")
      )
        continue;
      // Se recorta por lo que lo contiene: si algún antecesor se desplaza en ese eje, está al alcance.
      let scrollX = false,
        scrollY = false,
        cut = "";
      for (let p = e.parentElement; p; p = p.parentElement) {
        const s = getComputedStyle(p),
          b = p.getBoundingClientRect();
        if (/auto|scroll/.test(s.overflowX)) scrollX = true;
        if (/auto|scroll/.test(s.overflowY)) scrollY = true;
        if (!scrollX && /hidden|clip/.test(s.overflowX) && (r.right > b.right + 2 || r.left < b.left - 2))
          cut = `recortado a lo ancho por ${name(p)}`;
        if (!scrollY && /hidden|clip/.test(s.overflowY) && (r.bottom > b.bottom + 2 || r.top < b.top - 2))
          cut = `recortado a lo alto por ${name(p)}`;
      }
      if (!scrollX && (r.right > W + 1 || r.left < -1)) cut = "fuera a lo ancho";
      if (!scrollY && (r.bottom > H + 1 || r.top < -1)) cut = "fuera a lo alto";
      if (cut) {
        out.push(`${name(e)} ${cut}`);
        continue;
      }
      if (scrollX || scrollY) continue;
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (hit && hit !== e && !e.contains(hit) && !hit.contains(e) && !hit.closest(".tip,.menu-pop"))
        out.push(`${name(e)} tapado por ${name(hit)}`);
    }
    return out;
  });

async function open(page: Page, tablet: boolean, prefs: { uiScale: number; highContrast: boolean }, theme: "light" | "dark") {
  await page.addInitScript((p) => localStorage.setItem("estudio.appearance.v1", JSON.stringify(p)), prefs);
  await page.goto(tablet ? "/?tablet=1" : "/");
  await page.waitForFunction(() => !!(window as any).__studio);
  await page.evaluate((t) => (window as any).__studio.useApp.getState().setTheme(t), theme);
}

async function sweep(page: Page, tag: string) {
  const found: string[] = [];
  const check = async (mode: string) => {
    await page.waitForTimeout(700);
    for (const p of await problems(page)) found.push(`${mode}: ${p}`);
    await shot(page, `${tag}-${mode}`);
  };
  await check("Inicio");
  await createFromHome(page, "Foto");
  for (const mode of MODES) {
    await page.evaluate((id) => (window as any).__studio.useApp.getState().switchWorkspace(id), mode === "UI" ? "ui" : mode.toLowerCase());
    await check(mode);
  }
  expect(found, found.join("\n")).toEqual([]);
}

// El escritorio al 90 % y al 130 % equivale, para la página, a una ventana de 1440×900 dividida por el tamaño (es lo que hace el zoom nativo).
for (const [scale, theme, contrast] of [
  [0.9, "light", false],
  [1.3, "light", false],
  [1.3, "dark", false],
  [1, "light", true],
  [1, "dark", true],
  [1.3, "light", true],
  [0.9, "dark", true],
] as const) {
  test.describe(`escritorio ${scale * 100} % ${theme}${contrast ? " alto contraste" : ""}`, () => {
    test.use({ viewport: { width: Math.round(1440 / scale), height: Math.round(900 / scale) }, deviceScaleFactor: scale });
    test("todos los modos caben", async ({ page }) => {
      test.setTimeout(150_000);
      await open(page, false, { uiScale: 1, highContrast: contrast }, theme);
      await sweep(page, `esc-${scale * 100}-${theme}${contrast ? "-contraste" : ""}`);
    });
  });
}

for (const [label, width, height] of [
  ["vertical", 1048, 1678],
  ["horizontal", 1678, 1048],
] as const) {
  for (const [scale, theme, contrast] of [
    [0.9, "light", false],
    [1.3, "light", false],
    [1.3, "dark", true],
    [1, "light", true],
    [0.9, "dark", true],
  ] as const) {
    test.describe(`tablet ${label} ${scale * 100} % ${theme}${contrast ? " alto contraste" : ""}`, () => {
      test.use({ viewport: { width, height }, hasTouch: true, isMobile: true, userAgent: ANDROID });
      test("todos los modos caben", async ({ page }) => {
        test.setTimeout(150_000);
        await open(page, true, { uiScale: scale, highContrast: contrast }, theme);
        // La etiqueta viewport cambió de verdad el ancho útil.
        await expect.poll(() => page.evaluate(() => window.innerWidth)).toBeLessThanOrEqual(Math.round(width / scale) + 2);
        await expect.poll(() => page.evaluate(() => window.innerWidth)).toBeGreaterThanOrEqual(Math.round(width / scale) - 2);
        await sweep(page, `tab-${label}-${scale * 100}-${theme}${contrast ? "-contraste" : ""}`);
      });
    });
  }
}

test("se elige en Apariencia y en el buscador, y se recuerda", async ({ page }) => {
  await page.goto("/");
  await page.waitForFunction(() => !!(window as any).__studio);
  await createFromHome(page, "Foto");
  await page.getByTestId("appearance-open").click();
  await page.getByTestId("contrast-toggle").click();
  await expect(page.locator("html")).toHaveAttribute("data-contrast", "high");
  await page.getByTestId("scale-115").click();
  await expect(page.locator("html")).toHaveAttribute("data-ui-scale", "1.15");
  await expect(page.getByTestId("scale-115")).toHaveAttribute("aria-checked", "true");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-contrast", "high");
  await expect(page.locator("html")).toHaveAttribute("data-ui-scale", "1.15");
  await page.keyboard.press("Control+k");
  await page.keyboard.type("tamaño de la interfaz 100");
  await page.keyboard.press("Enter");
  await expect(page.locator("html")).toHaveAttribute("data-ui-scale", "1");
});

test.describe("tablet agrandada", () => {
  test.use({ viewport: { width: 1048, height: 1678 }, hasTouch: true, isMobile: true, userAgent: ANDROID });
  test("los menús van en una fila y los botones flotantes no tapan la barra", async ({ page }) => {
    await open(page, true, { uiScale: 1.3, highContrast: false }, "light");
    await createFromHome(page, "Video");
    await page.waitForTimeout(900);
    const menus = (await page.locator(".photo-menus").boundingBox())!;
    expect(menus.height).toBeLessThan(70);
    for (const b of await page.locator(".photo-menus button:visible").all()) {
      const r = (await b.boundingBox())!;
      expect(r.x + r.width).toBeLessThanOrEqual(menus.x + menus.width + 1);
    }
    const dock = (await page.locator(".float-dock").boundingBox())!;
    const reel = (await page.getByRole("button", { name: /Reel 9:16/ }).boundingBox())!;
    expect(dock.y).toBeGreaterThanOrEqual(reel.y + reel.height);
    await shot(page, "tab-vertical-130-video-una-fila");
    // La ventana de Apariencia cabe y se desplaza por dentro.
    await page.getByTestId("appearance-open").click();
    const pop = (await page.locator(".appearance-pop").boundingBox())!;
    const h = await page.evaluate(() => window.innerHeight);
    expect(pop.y + pop.height).toBeLessThanOrEqual(h + 1);
    await shot(page, "tab-vertical-130-apariencia");
  });
});

test("«Más contraste» del sistema lo activa sin tocar nada", async ({ page }) => {
  await page.emulateMedia({ contrast: "more" });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-contrast", "high");
  await page.emulateMedia({ contrast: "no-preference" });
  await expect(page.locator("html")).not.toHaveAttribute("data-contrast", "high");
});
