import { expect, test, type Page } from "@playwright/test";
import { abrV6 } from "../apps/desktop/src/draw/abrFixture";
import { boot } from "./helpers";

// Las lecciones del modo Dibujo, hechas como las haría el alumno: cada paso se detecta solo.

const start = async (page: Page, id: string) => {
  await page.getByTestId("school-open").click();
  await page.getByTestId(`lesson-${id}`).click();
  await page.getByTestId("school-start").click();
  await expect(page.getByTestId("draw-bar")).toBeVisible();
  await page.waitForTimeout(700);
  // La tarjeta del maestro no queda debajo de la cápsula de herramientas.
  const card = (await page.getByTestId("teacher").boundingBox())!;
  const bar = (await page.getByTestId("draw-bar").boundingBox())!;
  const apart =
    card.x >= bar.x + bar.width || bar.x >= card.x + card.width || card.y >= bar.y + bar.height || bar.y >= card.y + card.height;
  expect(apart, "maestro y cápsula no se enciman").toBe(true);
};

/** Un trazo dentro del lienzo, a la derecha de la tarjeta del maestro. */
async function stroke(page: Page, i: number, hold = 0) {
  const box = (await page.locator(".viewport").boundingBox())!;
  const x = box.x + box.width * 0.5;
  const y = box.y + box.height * (0.3 + (i % 6) * 0.07);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y + 20, { steps: 6 });
  if (hold) await page.waitForTimeout(hold);
  await page.mouse.up();
  await page.waitForTimeout(250);
}
const strokes = async (page: Page, n: number) => {
  for (let i = 0; i < n; i++) await stroke(page, i);
};
const say = (page: Page, text: string) => expect(page.getByTestId("teacher-say")).toContainText(text, { timeout: 8000 });
const done = (page: Page) => expect(page.getByTestId("teacher")).toContainText("¡Lección completa!", { timeout: 8000 });

test("pinceles, borrador y capas", async ({ page }) => {
  const errors = await boot(page);
  await start(page, "dm-pinceles");
  await page.getByTestId("draw-settings").click();
  await page.getByTestId("draw-group-Boceto").click();
  await page.getByTestId("draw-preset-lapiz").click();
  await say(page, "boceto rápido");
  await page.keyboard.press("Escape");
  await strokes(page, 3);
  await say(page, "borrador");
  await page.getByTestId("draw-eraser").click();
  await say(page, "capa nueva");
  await page.locator('.sidepanel button[title="Nueva capa"]').click();
  await say(page, "Vuelve al pincel");
  await page.getByTestId("draw-brush").click();
  await say(page, "Repasa");
  await strokes(page, 2);
  await done(page);
  expect(errors).toEqual([]);
});

test("simetría", async ({ page }) => {
  const errors = await boot(page);
  await start(page, "dm-simetria");
  const pick = async (id: string) => {
    await page.getByTestId("draw-assist").click();
    await page.getByTestId(id).click();
    await page.getByTestId("draw-assist").click();
  };
  await pick("draw-sym-vertical");
  await say(page, "media vasija");
  await strokes(page, 4);
  await say(page, "Radial");
  await pick("draw-sym-radial");
  await say(page, "pétalos");
  await strokes(page, 3);
  await say(page, "Quita la simetría");
  await page.screenshot({ path: "test-results/escuela-dibujo-simetria.png" });
  await pick("draw-sym-off");
  await done(page);
  expect(errors).toEqual([]);
});

test("perspectiva y formas", async ({ page }) => {
  const errors = await boot(page);
  await start(page, "dm-perspectiva");
  const pick = async (id: string) => {
    await page.getByTestId("draw-assist").click();
    await page.getByTestId(id).click();
    await page.getByTestId("draw-assist").click();
  };
  await pick("draw-persp-one");
  await say(page, "pasillo");
  await strokes(page, 4);
  await say(page, "2 puntos");
  await pick("draw-persp-two");
  await say(page, "esquina");
  await strokes(page, 6);
  await say(page, "Quita las guías");
  await pick("draw-persp-off");
  await done(page);

  await page.getByRole("button", { name: "Cerrar maestro" }).click();
  await start(page, "dm-formas");
  await stroke(page, 0, 900);
  await say(page, "círculo");
  await stroke(page, 1, 900);
  await say(page, "rectángulo");
  await stroke(page, 2, 900);
  await say(page, "compara");
  await page.getByTestId("teacher-ok").or(page.getByTestId("teacher-skip")).first().click();
  await done(page);
  expect(errors).toEqual([]);
});

test("colorear con referencia y grabar", async ({ page }) => {
  const errors = await boot(page);
  await start(page, "dm-color");
  await page.screenshot({ path: "test-results/escuela-dibujo-color.png" });
  await page.getByTestId("draw-hands").click();
  await page.getByTestId("draw-record").click();
  await say(page, "Líneas");
  await page.getByTestId("draw-hands").click();
  await page.locator(".sidepanel .lname", { hasText: "Líneas" }).click();
  await page.getByTestId("layer-act-reference").click();
  await say(page, "bote");
  await page.locator(".sidepanel .lname", { hasText: "Color" }).click();
  await page.getByTestId("draw-bucket").click();
  const box = (await page.locator(".viewport").boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.5);
  await say(page, "Solo sobre lo pintado");
  await page.getByTestId("layer-act-alpha").click();
  await say(page, "sombrea");
  await page.getByTestId("draw-brush").click();
  await strokes(page, 2);
  await say(page, "video");
  expect(errors).toEqual([]);
});

test("acuarela y óleo", async ({ page }) => {
  const errors = await boot(page);
  await start(page, "dm-humedos");
  const preset = async (id: string) => {
    await page.getByTestId("draw-settings").click();
    await page.getByTestId("draw-group-Pintura").click();
    await page.getByTestId(id).click();
    await page.keyboard.press("Escape");
  };
  await preset("draw-preset-acuarela-viva");
  await say(page, "mancha");
  await strokes(page, 2);
  await say(page, "antes de que se seque");
  await strokes(page, 2);
  await say(page, "«Óleo»");
  await preset("draw-preset-oleo-vivo");
  await say(page, "Arrastra la pintura");
  await strokes(page, 2);
  await say(page, "Cambia «Mezcla»");
  await page.getByTestId("draw-settings").click();
  await page.getByRole("slider", { name: "Mezcla" }).fill("80");
  await done(page);
  expect(errors).toEqual([]);
});

test("importar un .abr", async ({ page }) => {
  const errors = await boot(page);
  await start(page, "dm-importar");
  await page.getByTestId("draw-settings").click();
  await page.getByTestId("draw-group-Importados").click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByTestId("draw-import-abr").click();
  const file = Buffer.from(abrV6([], [{ name: "Redondo de práctica", diameter: 40, spacing: 25, hardness: 0 }]));
  await (await chooser).setFiles({ name: "practica.abr", mimeType: "application/octet-stream", buffer: file });
  await say(page, "tres trazos");
  await page.keyboard.press("Escape");
  await strokes(page, 3);
  await say(page, "se parece");
  expect(errors).toEqual([]);
});

test("transformar solo lo seleccionado", async ({ page }) => {
  const errors = await boot(page);
  await start(page, "dm-seleccion");
  await page.getByTestId("draw-select").click();
  await page.getByTestId("draw-lasso").click();
  await say(page, "Rodea el círculo");
  const circle = await page.evaluate(() => {
    const { doc, wsUi } = (window as any).__studio.useApp.getState();
    const view = wsUi.dibujo.view;
    const c = document.querySelector(".viewport")!.getBoundingClientRect();
    return {
      x: c.x + view.panX + doc.width * 0.3 * view.zoom,
      y: c.y + view.panY + doc.height * 0.5 * view.zoom,
      r: doc.height * 0.22 * view.zoom,
    };
  });
  await page.mouse.move(circle.x + circle.r, circle.y);
  await page.mouse.down();
  for (let a = 1; a <= 24; a++)
    await page.mouse.move(circle.x + circle.r * Math.cos((a * Math.PI) / 12), circle.y + circle.r * Math.sin((a * Math.PI) / 12));
  await page.mouse.up();
  await say(page, "Transformar lo seleccionado");
  await page.getByTestId("draw-select").click();
  await page.getByTestId("draw-transform").click();
  await say(page, "Aplicar");
  await page.mouse.move(circle.x, circle.y);
  await page.mouse.down();
  await page.mouse.move(circle.x + 40, circle.y - 60, { steps: 6 });
  await page.mouse.up();
  await page.getByTestId("draw-tf-apply").click();
  await say(page, "Quita la selección");
  await page.getByTestId("draw-select").click();
  await page.getByTestId("draw-deselect").click();
  await done(page);
  expect(errors).toEqual([]);
});

test.describe("tablet", () => {
  test.use({ viewport: { width: 1280, height: 800 }, hasTouch: true });
  test("la lección de simetría se ve y se completa su primer paso", async ({ page }) => {
    await page.goto("/?tablet=1");
    await page.waitForFunction(() => !!(window as any).__studio);
    await start(page, "dm-simetria");
    await page.screenshot({ path: "test-results/escuela-dibujo-tablet.png" });
    await page.getByTestId("draw-assist").click();
    await page.getByTestId("draw-sym-vertical").click();
    await say(page, "media vasija");
  });
});

test.describe("video, nivel profesional", () => {
  const video = async (page: Page, id: string) => {
    await page.getByTestId("school-open").click();
    await page.getByTestId(`lesson-${id}`).click();
    await page.getByTestId("school-start").click();
    await expect(page.getByTestId("clip").nth(2)).toBeVisible();
    await page.waitForTimeout(500);
  };

  test("organizar y subtitular", async ({ page }) => {
    const errors = await boot(page);
    await video(page, "vid-organizar");
    await page.getByRole("button", { name: "+ Pista de video" }).click();
    await say(page, "segunda toma");
    await page.getByTestId("ruler").click({ position: { x: 120, y: 8 } });
    await page.getByTestId("marker-add").click();
    await say(page, "Corta un clip");
    await page.getByTestId("clip").first().click();
    await page.getByTestId("ruler").click({ position: { x: 90, y: 8 } });
    await page.getByTestId("split").click();
    await say(page, "Guarda el proyecto");

    await page.getByRole("button", { name: "Salir de la lección" }).click();
    await video(page, "vid-subtitulos");
    await page.getByTestId("tab-subs").click();
    await say(page, "línea en el cabezal");
    await page.getByTestId("cue-add").click();
    await say(page, "frase corta");
    await page.getByTestId("cue-text").fill("Hola a todos");
    await page.getByTestId("cue-text").blur();
    await say(page, "Exportar");
    expect(errors).toEqual([]);
  });

  test("mezcla y entrega por plataforma", async ({ page }) => {
    const errors = await boot(page);
    await video(page, "vid-mezcla");
    const music = page.locator('[data-testid="clip"][title^="musica"]');
    await music.click();
    await page.getByRole("slider", { name: "Volumen (%)" }).fill("40");
    await say(page, "fundido de salida");
    await page.getByRole("slider", { name: "Fundido de salida (s)" }).fill("1");
    await say(page, "Silencia");
    await page.getByTitle("Silenciar pista").first().click();
    await say(page, "Exportar");
    await page.getByTestId("export").click();
    await done(page);
    await page.getByTestId("export-dialog").getByRole("button", { name: "Cancelar" }).click();

    await page.getByRole("button", { name: "Cerrar maestro" }).click();
    await video(page, "vid-plataformas");
    await page.getByTestId("reel-format").click();
    await say(page, "Reencuadra");
    await page.getByTestId("clip").nth(1).click();
    await page.getByRole("slider", { name: "Escala" }).fill("150");
    await say(page, "elige el tamaño");
    await page.getByTestId("export").click();
    await say(page, "Proyecto final");
    await page.getByTestId("export-dialog").getByRole("button", { name: "Cancelar" }).click();
    expect(errors).toEqual([]);
  });
});
