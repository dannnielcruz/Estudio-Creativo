import { expect, test } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

test.describe("Repetidor", () => {
  test("repite una capa de Vector con desplazamiento y se puede apagar", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Vector");
    await page.evaluate(() => {
      const st = (window as any).__studio;
      st.useApp.getState().commit("cuadro", (d: any) => ({
        ...d,
        layers: [
          ...d.layers,
          {
            id: "R1",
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
                  [60, 0],
                  [60, 60],
                  [0, 60],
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
      st.useVector.getState().setSel(["R1"]);
    });
    const layer = () => page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers.find((l: any) => l.id === "R1"));
    await page.getByRole("button", { name: /Repetidor/ }).click();
    await page.getByTestId("rep-on").check();
    expect((await layer()).repeater).toMatchObject({ copies: 6, dx: 40 });
    await page.getByTestId("rep-on").uncheck();
    expect((await layer()).repeater).toBeUndefined();
    expect(errors).toEqual([]);
  });
});
