import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

// Auditoría de "Tinta y luz": todo control clicable tiene estado :active (y por tanto hover/foco globales),
// áreas de acierto de al menos 28px y ningún texto de interfaz por debajo de 12px.
const SPACES = ["Foto", "Vector", "Revelado", "Video", "Motion", "UI / Web", "Contenido", "Marca"];

async function audit(page: Page) {
  return page.evaluate(() => {
    // Reglas CSS con :active → selectores sin el pseudo para poder comprobarlos con matches()
    const activeSelectors: string[] = [];
    const walk = (rules: CSSRuleList) => {
      for (const r of Array.from(rules)) {
        if (r instanceof CSSStyleRule && r.selectorText.includes(":active")) {
          for (const part of r.selectorText.split(/,(?![^()]*\))/)) {
            if (!part.includes(":active")) continue;
            const base = part
              .replace(/:active(:not\(:disabled\))?/g, "")
              .replace(/::[\w-]+(\([^)]*\))?/g, "")
              .trim();
            if (base) activeSelectors.push(base);
          }
        } else if ("cssRules" in r) walk((r as CSSGroupingRule).cssRules);
      }
    };
    for (const sheet of Array.from(document.styleSheets)) {
      try {
        walk(sheet.cssRules);
      } catch {
        /* hoja externa */
      }
    }
    const hasActive = (el: Element) =>
      activeSelectors.some((s) => {
        try {
          return el.matches(s);
        } catch {
          return false;
        }
      });
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none";
    };
    const label = (el: Element) =>
      `${el.tagName.toLowerCase()}.${(el.getAttribute("class") || "").split(" ").join(".")}${el.getAttribute("aria-label") ? `[${el.getAttribute("aria-label")}]` : ""}${(el.textContent || "").trim().slice(0, 18) ? ` «${(el.textContent || "").trim().slice(0, 18)}»` : ""}`;
    const noActive: string[] = [],
      small: string[] = [],
      tinyText: string[] = [];
    for (const el of Array.from(document.querySelectorAll("*"))) {
      if (el.closest("svg") && el.tagName.toLowerCase() !== "svg") continue;
      if (!visible(el)) continue;
      const cs = getComputedStyle(el);
      const HOST =
        ".layers li,.history li,.tree-row,.media-card,.cloud-entry,.chipbtn,button,[role=button],[role=tab],[role=menuitem],select,summary,label.swatch,input[type=checkbox],input[type=color],input[type=range]";
      const clickable =
        el.matches(HOST) ||
        (cs.cursor === "pointer" &&
          !el.parentElement?.closest(HOST) &&
          !el.parentElement?.closest("[data-clickable]") &&
          cs.pointerEvents !== "none" &&
          el.tagName !== "LABEL");
      if (clickable && !(el as HTMLButtonElement).disabled && !el.closest("svg")) {
        if (!hasActive(el)) noActive.push(label(el));
        if (el.closest(".clip,.tl-ruler,.tl-lane,.handle,.stage,.ui-viewport,.vcanvas")) continue;
        const r = el.getBoundingClientRect();
        const host = el.matches("input[type=checkbox],input[type=range],input[type=color]") ? (el.closest("label") ?? el) : el;
        const hr = host.getBoundingClientRect();
        if (Math.max(r.height, hr.height) < 27.5 || Math.max(r.width, hr.width) < 27.5)
          small.push(`${label(el)} ${Math.round(r.width)}×${Math.round(r.height)}`);
      }
      // Texto propio ≥ 12px (se ignora el texto dentro de lienzos/overlays de documento)
      const own = Array.from(el.childNodes).some((n) => n.nodeType === 3 && (n.textContent || "").trim().length > 0);
      if (own && parseFloat(cs.fontSize) < 11.99 && !el.closest(".stage,.viewport canvas,.ui-viewport,.vcanvas,.preview-frame"))
        tinyText.push(`${label(el)} ${cs.fontSize}`);
    }
    return { noActive: [...new Set(noActive)], small: [...new Set(small)], tinyText: [...new Set(tinyText)] };
  });
}

for (const space of SPACES) {
  test(`auditoría de estados y tamaños · ${space}`, async ({ page }) => {
    await boot(page);
    await createFromHome(page, space);
    await page.waitForTimeout(400);
    const r = await audit(page);
    expect(r.noActive, "controles sin :active").toEqual([]);
    expect(r.small, "áreas de acierto < 28px").toEqual([]);
    expect(r.tinyText, "texto < 12px").toEqual([]);
  });
}

// Vistas secundarias de Contenido y Marca (con contenido real para que existan todos los controles)
test("auditoría de estados · Contenido (redes, íconos) y kit de marca", async ({ page }) => {
  await boot(page);
  await createFromHome(page, "Contenido");
  await page.getByTestId("tpl-consejo").click();
  await page.getByTestId("make-carousel").click();
  await page.waitForTimeout(300);
  let r = await audit(page);
  expect(r, "redes").toEqual({ noActive: [], small: [], tinyText: [] });
  await page.getByTestId("content-kind").click();
  await page.getByTestId("tab-iconos").click();
  await page.getByTestId("icon-tpl-app-ios").click();
  await page.waitForTimeout(300);
  r = await audit(page);
  expect(r, "íconos").toEqual({ noActive: [], small: [], tinyText: [] });
  await page.locator("nav.switcher button.ws-tab", { hasText: "Marca" }).click();
  await page.getByTestId("brand-tab-kit").click();
  await page.waitForTimeout(200);
  r = await audit(page);
  expect(r, "kit de marca").toEqual({ noActive: [], small: [], tinyText: [] });
});

test("auditoría de estados · Inicio", async ({ page }) => {
  await boot(page);
  const r = await audit(page);
  expect(r.noActive).toEqual([]);
  expect(r.small).toEqual([]);
  expect(r.tinyText).toEqual([]);
});
