import { expect, test } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

test.describe("Vector: pincel de arte y dispersión", () => {
  test("activar el pincel sustituye el trazo por copias", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Vector");
    await page.evaluate(() => {
      const st = (window as any).__studio;
      st.useApp.getState().commit("curva", (d: any) => ({
        ...d,
        layers: [
          ...d.layers,
          {
            id: "B1",
            kind: "path",
            name: "Curva",
            visible: true,
            locked: false,
            opacity: 1,
            blendMode: "normal",
            x: 100,
            y: 100,
            subpaths: [
              {
                closed: false,
                nodes: [
                  [0, 0],
                  [300, 80],
                ].map(([x, y]) => ({ x, y, inX: 0, inY: 0, outX: 0, outY: 0 })),
              },
            ],
            fill: null,
            stroke: "#ff0000",
            strokeWidth: 4,
            fillRule: "nonzero",
            join: "miter",
            cap: "butt",
            miterLimit: 4,
            groupId: null,
            dash: [],
          },
        ],
      }));
      st.useVector.getState().setSel(["B1"]);
    });
    const brush = () => page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers.find((l: any) => l.id === "B1").brush);
    await page.locator('[data-act="brush-on"]').click();
    expect(await brush()).toMatchObject({ shape: "circle" });
    await page.getByTestId("brush-shapes").getByText("Estrella").click();
    expect(await brush()).toMatchObject({ shape: "star" });
    await page.locator('[data-act="brush-off"]').click();
    expect(await brush()).toBeUndefined();
    expect(errors).toEqual([]);
  });
});
