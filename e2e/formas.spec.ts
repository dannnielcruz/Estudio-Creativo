import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { createFromHome, switchTo } from "./helpers";

/** Forma renderizada: los controles a la vista son cápsulas o círculos, en escritorio y en tablet. */
for (const [name, url] of [
  ["escritorio", "/"],
  ["tablet", "/?tablet=1"],
] as const) {
  test(`Formas en ${name}: ningún control con esquinas cuadradas`, async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.goto(url);
    await page.waitForFunction(() => !!(window as any).__studio);
    await createFromHome(page, "Foto");
    for (const space of ["Foto", "Vector", "Video", "Motion", "Contenido"]) {
      await switchTo(page, space);
      await page.waitForTimeout(400);
      const square = await page.evaluate(() =>
        [
          ...document.querySelectorAll(
            ".app :is(button, select, input[type=text], input[type=number], input[type=color], input[type=checkbox], [role=tab], [role=menuitem], .toolbar, .context-bar, .statusbar)",
          ),
        ].flatMap((el) => {
          const r = el.getBoundingClientRect(),
            s = getComputedStyle(el),
            side = Math.min(r.width, r.height);
          // Las tarjetas (más de 72 px) siguen la regla de contenedores: radio amplio.
          if (side < 8 || s.visibility === "hidden" || el.matches("[class*=card], [class*=thumb], [class*=tpl]")) return [];
          // La mayor de las cuatro: las pestañas pegadas al borde son media cápsula.
          const radius = Math.max(
            ...[s.borderTopLeftRadius, s.borderTopRightRadius].map((v) => (v.endsWith("%") ? (parseFloat(v) / 100) * side : parseFloat(v))),
          );
          return radius >= (side > 72 ? 16 : side / 2 - 1.5) ? [] : [`${el.className} ${radius}px de ${side}px`];
        }),
      );
      expect(square, space).toEqual([]);
    }
  });
}

/**
 * Regla de forma: controles en cápsula o círculo, contenedores y miniaturas con radio amplio.
 * Todo radio sale de un token de forma; un valor suelto nuevo hace fallar esta prueba.
 */
const SRC = fileURLToPath(new URL("../apps/desktop/src", import.meta.url));
const ALLOWED =
  /^(var\(--r-(control|pill|island|card|tile|box|thumb|clip|in-island|in-card)(,[^)]*)?\)|calc\(var\(--r-(tile|card|island)\)[^;]*\)|50%|999px|inherit|0)$/;
/** Lo que representa contenido del usuario o una forma exacta, no un control de la interfaz. */
const CONTENT: Record<string, string> = {
  ".ct-frame": "mesa de la pieza",
  ".ct-frame.icon": "mesa del icono",
  ".mo-frame": "fotograma",
  ".preview-frame.device": "dispositivo simulado",
  ".player-device": "dispositivo simulado",
  ".pf-phone": "dispositivo simulado",
  ".pf-screen": "dispositivo simulado",
  ".preset-shape": "proporción del formato",
  ".ui-text-editor": "texto sobre el lienzo",
  ".kf.lin": "forma del fotograma clave",
  ".kf.hold": "forma del fotograma clave",
  ".mo-keybtn i": "rombo del fotograma clave",
  ".cm-pin": "globo que señala el punto comentado",
};
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : /\.(css|tsx)$/.test(e.name) ? [join(dir, e.name)] : [],
  );

test.describe("formas del sistema en el código", () => {
  test("las hojas de estilo solo usan radios del sistema", () => {
    const bad: string[] = [];
    for (const f of files(SRC).filter((f) => f.endsWith(".css") && !f.endsWith("tokens.css"))) {
      const css = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
      for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        const sel = selector.trim().replace(/\s+/g, " ");
        if (CONTENT[sel]) continue;
        for (const [, value] of body.matchAll(/border(?:-[a-z]+-[a-z]+)?-radius\s*:\s*([^;]+)/g)) {
          const v = value.replace("!important", "").trim();
          const parts = v.startsWith("calc(") ? [v] : v.split(/\s+(?![^(]*\))/);
          if (!parts.every((p) => ALLOWED.test(p))) bad.push(`${relative(SRC, f)}  ${sel}  ${v}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  test("los estilos en línea tampoco inventan radios", () => {
    // Las asas de transformación del texto conservan su forma exacta.
    const bad = files(SRC)
      .filter((f) => f.endsWith(".tsx") && !/TextEditor|IconView/.test(f))
      .flatMap((f) => [...readFileSync(f, "utf8").matchAll(/borderRadius:\s*([0-9][^,}]*)/g)].map((m) => `${relative(SRC, f)}  ${m[1]}`));
    expect(bad).toEqual([]);
  });
});
