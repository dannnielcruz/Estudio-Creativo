import { expect, test, type Page } from "@playwright/test";
import { DOC, boot, createFromHome } from "./helpers";

const layers = (page: Page) =>
  page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers.filter((l: any) => l.kind === "path"));
async function addPath(page: Page, spec: "rect" | "line" | "wavy") {
  return page.evaluate(
    async ([DOC, spec]) => {
      const D: any = await import(/* @vite-ignore */ DOC as string);
      const s = (window as any).__studio.useApp.getState();
      const pts = Array.from({ length: 41 }, (_, i) => D.anchor(i * 5, Math.sin((i / 40) * Math.PI) * 30));
      const subpaths =
        spec === "rect"
          ? D.rectPath(100, 60)
          : spec === "line"
            ? [{ closed: false, nodes: [D.anchor(0, 0), D.anchor(100, 0), D.anchor(100, 80)] }]
            : [{ closed: false, nodes: pts }];
      const l = D.newPathLayer({ x: 200, y: 200, subpaths, fill: spec === "rect" ? "#6d5efc" : null, stroke: "#ff0000", strokeWidth: 12 });
      s.commit("Trazado", (d: any) => D.addLayer(d, l, null));
      (window as any).__studio.useVector.getState().setSel([l.id]);
      return l.id as string;
    },
    [DOC, spec] as const,
  );
}

test.describe("Vector: operaciones de trazado", () => {
  test("contorno de trazo convierte el trazo en forma rellena", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Vector");
    await addPath(page, "line");
    await page.locator('[data-act="outline-stroke"]').click();
    const [l] = await layers(page);
    expect(l.stroke).toBeNull();
    expect(l.fill).toBe("#ff0000");
    expect(l.subpaths.every((s: any) => s.closed)).toBe(true);
    await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
    expect((await layers(page))[0].stroke).toBe("#ff0000");
    expect(errors).toEqual([]);
  });

  test("desplazar ensancha y encoge un rectángulo", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Vector");
    await addPath(page, "rect");
    const width = async () => {
      const [l] = await layers(page);
      const xs = l.subpaths.flatMap((s: any) => s.nodes.map((n: any) => n.x));
      return Math.max(...xs) - Math.min(...xs);
    };
    expect(await width()).toBeCloseTo(100, 0);
    await page.getByTestId("offset-dist").fill("10");
    await page.locator('[data-act="offset-path"]').click();
    expect(await width()).toBeGreaterThan(118);
    await page.getByTestId("offset-dist").fill("-20");
    await page.locator('[data-act="offset-path"]').click();
    expect(await width()).toBeLessThan(105);
    expect(errors).toEqual([]);
  });

  test("simplificar reduce nodos y tijeras parte el trazado", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Vector");
    const id = await addPath(page, "wavy");
    expect((await layers(page))[0].subpaths[0].nodes.length).toBe(41);
    await page.locator('[data-act="simplify-path"]').click();
    const n = (await layers(page))[0].subpaths[0].nodes.length;
    expect(n).toBeLessThan(20);
    await page.evaluate((id) => (window as any).__studio.useVector.getState().setNodes([{ layerId: id, sub: 0, idx: 2 }]), id);
    await page.locator('[data-act="cut-nodes"]').click();
    expect((await layers(page))[0].subpaths.length).toBe(2);
    expect(errors).toEqual([]);
  });
});
