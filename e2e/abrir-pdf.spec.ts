import { expect, test } from "@playwright/test";
import { boot } from "./helpers";

/** PDF mínimo de dos páginas de 100×60 pt con un cuadro rojo. */
function pdf(): Buffer {
  const stream = "1 0 0 rg 20 10 60 40 re f";
  const page = "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 60] /Contents 5 0 R >>";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>",
    page,
    page,
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let out = "%PDF-1.4\n";
  const at = objects.map((body, i) => {
    const offset = out.length;
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return offset;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  out += at.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out);
}

test("Abrir un PDF crea un proyecto con una capa por página", async ({ page }) => {
  const errors = await boot(page);
  await page.evaluate(
    async (bytes) => {
      const file = new File([new Uint8Array(bytes)], "Cartel.pdf", { type: "application/pdf" });
      await (window as any).__studio.useApp.getState().openFile(file);
    },
    [...pdf()],
  );
  const doc = await page.evaluate(() => {
    const d = (window as any).__studio.useApp.getState().doc;
    return { name: d.name, width: d.width, height: d.height, layers: d.layers.map((l: any) => [l.name, l.visible]) };
  });
  expect(doc).toEqual({
    name: "Cartel",
    width: 200,
    height: 120,
    layers: [
      ["Página 1", true],
      ["Página 2", false],
    ],
  });
  await expect
    .poll(() =>
      page.evaluate(() => {
        const c = document.querySelector(".viewport canvas") as HTMLCanvasElement;
        return Array.from(c.getContext("2d")!.getImageData(c.width >> 1, c.height >> 1, 1, 1).data);
      }),
    )
    .toEqual([255, 0, 0, 255]);
  expect(errors).toEqual([]);
});
