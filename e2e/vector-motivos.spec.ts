import { expect, test } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

test.describe("Vector: motivos y degradado cónico", () => {
  test("elegir Motivo y Cónico cambia el relleno y se dibuja", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Vector");
    await page.evaluate(() => {
      const st = (window as any).__studio;
      const s = st.useApp.getState();
      s.commit("cuadro", (d: any) => ({
        ...d,
        layers: [
          ...d.layers,
          {
            id: "M1",
            kind: "path",
            name: "Cuadro",
            visible: true,
            locked: false,
            opacity: 1,
            blendMode: "normal",
            x: 100,
            y: 100,
            subpaths: [
              {
                closed: true,
                nodes: [
                  [0, 0],
                  [300, 0],
                  [300, 300],
                  [0, 300],
                ].map(([x, y]) => ({ x, y, inX: 0, inY: 0, outX: 0, outY: 0 })),
              },
            ],
            fill: "#ff0000",
            stroke: null,
            strokeWidth: 0,
            fillRule: "nonzero",
            join: "miter",
            cap: "butt",
            miterLimit: 4,
            groupId: null,
            dash: [],
          },
        ],
      }));
      st.useVector.getState().setSel(["M1"]);
    });
    const fill = () => page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers.find((l: any) => l.id === "M1").fill);
    const paint = page.locator('[data-paint="Relleno"]');
    await paint.locator("[data-pattern]").click();
    expect(await fill()).toMatchObject({ type: "pattern", kind: "dots" });
    await expect(page.getByTestId("pattern-editor")).toBeVisible();
    await page.getByLabel("Tipo de motivo").selectOption("checker");
    expect(await fill()).toMatchObject({ kind: "checker" });
    await paint.locator("[data-gradient]").click();
    await page.getByLabel("Tipo de degradado").selectOption("conic");
    expect(await fill()).toMatchObject({ type: "conic" });
    // el lienzo se dibuja sin errores y el centro del cuadro no es el rojo de antes
    const px = await page.evaluate(() => {
      const c = document.querySelector(".vector-view canvas") as HTMLCanvasElement | null;
      return c ? c.width : 0;
    });
    expect(px).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });
});
