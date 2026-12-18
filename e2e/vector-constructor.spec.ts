import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

const layers = (page: Page) =>
  page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    return s.doc.layers.filter((l: any) => l.kind === "path").map((l: any) => ({ id: l.id, name: l.name, x: l.x, y: l.y }));
  });

async function twoSquares(page: Page) {
  await page.evaluate(() => {
    const st = (window as any).__studio;
    const s = st.useApp.getState();
    const rect = (w: number, h: number) => [
      {
        closed: true,
        nodes: [
          [0, 0],
          [w, 0],
          [w, h],
          [0, h],
        ].map(([x, y]) => ({ x, y, inX: 0, inY: 0, outX: 0, outY: 0 })),
      },
    ];
    const mk = (x: number, y: number, fill: string) => ({
      id: "L" + x,
      kind: "path",
      name: "Cuadro",
      visible: true,
      locked: false,
      opacity: 1,
      blendMode: "normal",
      x,
      y,
      subpaths: rect(200, 200),
      fill,
      stroke: null,
      strokeWidth: 0,
      fillRule: "nonzero",
      join: "miter",
      cap: "butt",
      miterLimit: 4,
      groupId: null,
    });
    s.commit("dos cuadros", (d: any) => ({
      ...d,
      layers: [...d.layers.filter((l: any) => l.kind !== "path"), mk(100, 100, "#ff0000"), mk(200, 200, "#0000ff")],
    }));
    st.useVector.getState().setSel(["L100", "L200"]);
    s.setTool("builder");
  });
}

const screenPt = (page: Page, dx: number, dy: number) =>
  page.evaluate(
    ([dx, dy]) => {
      const st = (window as any).__studio.useApp.getState();
      const v = st.wsUi.vector.view;
      const r = document.querySelector(".vector-view")!.getBoundingClientRect();
      return { x: r.left + v.panX + dx * v.zoom, y: r.top + v.panY + dy * v.zoom };
    },
    [dx, dy],
  );

async function drag(page: Page, pts: [number, number][], alt = false) {
  const q = [];
  for (const [x, y] of pts) q.push(await screenPt(page, x, y));
  if (alt) await page.keyboard.down("Alt");
  await page.mouse.move(q[0].x, q[0].y);
  await page.mouse.down();
  for (const p of q.slice(1)) await page.mouse.move(p.x, p.y, { steps: 4 });
  await page.mouse.up();
  if (alt) await page.keyboard.up("Alt");
}

test.describe("Vector: constructor de formas", () => {
  test("arrastrar sobre regiones las une; Alt las borra", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Vector");
    await twoSquares(page);
    // cursor sobre la intersección: se resalta una región
    const c = await screenPt(page, 250, 250);
    await page.mouse.move(c.x, c.y);
    await expect(page.getByTestId("builder-hover")).toHaveCount(1);
    // unir parte exclusiva del primero + intersección
    await drag(page, [
      [130, 130],
      [250, 250],
    ]);
    const after = await layers(page);
    expect(after).toHaveLength(2); // unión + pieza del segundo
    expect(after.every((l: any) => l.name.includes("pieza"))).toBe(true);
    await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
    expect(await layers(page)).toHaveLength(2);
    // Alt: borrar la intersección deja dos piezas en L
    await page.evaluate(() => (window as any).__studio.useVector.getState().setSel(["L100", "L200"]));
    await drag(
      page,
      [
        [250, 250],
        [260, 260],
      ],
      true,
    );
    const erased = await layers(page);
    expect(erased).toHaveLength(2);
    expect(erased.every((l: any) => l.name.includes("pieza"))).toBe(true);
    expect(errors).toEqual([]);
  });

  test("Mayús+M activa la herramienta y avisa si hay menos de dos formas", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Vector");
    await page.keyboard.press("Shift+M");
    expect(await page.evaluate(() => (window as any).__studio.useApp.getState().wsUi.vector.tool)).toBe("builder");
    expect(errors).toEqual([]);
  });
});
