import { expect, test, type Page, type Route } from "@playwright/test";
import { deflateSync, crc32 } from "node:zlib";
import { addRectLayer, boot, createFromHome } from "./helpers";
import { DROPBOX, installTauriMock } from "./tauri-mock";

// Imagen con IA con un proveedor simulado (no hay red real ni llaves reales): la web usa fetch contra
// api.openai.com (interceptado) y el escritorio simulado usa los comandos ai_* de Rust. Los adaptadores y
// la validación de rutas se prueban en vitest y cargo test.

function png(w: number, h: number, rgba: [number, number, number, number]): Buffer {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(rgba, y * (w * 4 + 1) + 1 + x * 4);
  const chunk = (t: string, d: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(d.length);
    const body = Buffer.concat([Buffer.from(t), d]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
const RED = png(64, 64, [220, 40, 40, 255]);
const KEY = "sk-test-0123456789abcdef";

const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST, OPTIONS" };
interface Seen {
  url: string;
  auth: string | undefined;
  body: string;
}

/** Intercepta la API de OpenAI. `reply` decide la respuesta; todo lo visto queda en `seen`. */
async function mockOpenAI(page: Page, reply?: (n: number) => { status: number; json: unknown }) {
  const seen: Seen[] = [];
  await page.route("https://api.openai.com/**", async (route: Route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
    seen.push({ url: req.url(), auth: req.headers()["authorization"], body: req.postDataBuffer()?.toString("latin1") ?? "" });
    const r = reply?.(seen.length) ?? {
      status: 200,
      json: { data: [{ b64_json: RED.toString("base64") }, { b64_json: RED.toString("base64") }] },
    };
    await route.fulfill({ status: r.status, headers: CORS, contentType: "application/json", body: JSON.stringify(r.json) });
  });
  return seen;
}

const state = (page: Page) =>
  page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    return {
      w: s.doc.width,
      h: s.doc.height,
      layers: s.doc.layers.map((l: any) => ({
        name: l.name,
        visible: l.visible,
        x: l.x,
        y: l.y,
        width: l.width,
        height: l.height,
        kind: l.kind,
      })),
      active: s.activeLayerId,
    };
  });

async function connect(page: Page) {
  await page.getByTestId("ai-open").click();
  await expect(page.getByTestId("ai-connect")).toBeVisible();
  await page.getByTestId("ai-key").fill(KEY);
  await page.getByTestId("ai-key-save").click();
  await expect(page.getByTestId("ai-mode-generate")).toBeVisible();
}

test.describe("Imagen con IA (navegador)", () => {
  test("crear: pide la llave, genera, añade como capa y se deshace", async ({ page }) => {
    const seen = await mockOpenAI(page);
    const errors = await boot(page);
    await createFromHome(page, "Foto");
    await connect(page);
    await page.getByTestId("ai-prompt").fill("un zorro rojo");
    await expect(page.getByTestId("ai-run")).toBeEnabled();
    await page.getByTestId("ai-run").click();
    await expect(page.getByTestId("ai-results").locator("figure")).toHaveCount(2);
    expect(seen).toHaveLength(1);
    expect(seen[0].url).toBe("https://api.openai.com/v1/images/generations");
    expect(seen[0].auth).toBe(`Bearer ${KEY}`);
    expect(JSON.parse(seen[0].body)).toMatchObject({ model: "gpt-image-2", prompt: "un zorro rojo", n: 2, output_format: "png" });
    const before = (await state(page)).layers.length;
    await page.getByTestId("ai-use-0").click();
    const after = await state(page);
    expect(after.layers.length).toBe(before + 1);
    expect(after.layers.at(-1)).toMatchObject({ name: "Imagen IA", kind: "raster" });
    // deshacer quita la capa
    await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
    expect((await state(page)).layers.length).toBe(before);
    // la llave no se guardó en ningún lado (ajustes ni documento)
    const leak = await page.evaluate(
      (k) => JSON.stringify({ ...localStorage }).includes(k) || JSON.stringify((window as any).__studio.useApp.getState().doc).includes(k),
      KEY,
    );
    expect(leak).toBe(false);
    expect(errors).toEqual([]);
  });

  test("rellenar usa la selección y coloca el resultado exactamente ahí", async ({ page }) => {
    const seen = await mockOpenAI(page);
    await boot(page);
    await createFromHome(page, "Foto");
    await addRectLayer(page);
    await connect(page);
    await page.getByTestId("ai-mode-fill").click();
    await expect(page.getByTestId("ai-blocker")).toContainText("selección");
    await page.getByTestId("ai-settings-btn").click(); // ajustes y volver no pierde el estado
    await page.getByTestId("ai-settings-btn").click();
    await page.evaluate(() => (window as any).__studio.useApp.getState().setSelection({ x: 120, y: 140, width: 200, height: 160 }));
    await expect(page.getByTestId("ai-blocker")).toHaveCount(0);
    await page.getByTestId("ai-prompt").fill("un cielo azul");
    await page.getByTestId("ai-run").click();
    await expect(page.getByTestId("ai-results").locator("figure")).toHaveCount(2);
    expect(seen[0].url).toBe("https://api.openai.com/v1/images/edits");
    expect(seen[0].body).toContain('name="mask"');
    expect(seen[0].body).toContain('name="image"');
    expect(seen[0].body).toContain("un cielo azul");
    await page.getByTestId("ai-use-1").click();
    const s = await state(page);
    expect(s.layers.at(-1)).toMatchObject({ name: "Relleno IA", x: 120, y: 140, width: 200, height: 160 });
  });

  test("expandir amplía el lienzo y agrega la franja nueva", async ({ page }) => {
    await mockOpenAI(page);
    await boot(page);
    await createFromHome(page, "Foto");
    await connect(page);
    const { w, h } = await state(page);
    await page.getByTestId("ai-mode-expand").click();
    const sides = page.getByTestId("ai-sides");
    await sides.getByLabel("Ampliar izquierda (px)").fill("128");
    await sides.getByLabel("Ampliar derecha (px)").fill("64");
    await page.getByTestId("ai-run").click();
    await expect(page.getByTestId("ai-results").locator("figure")).toHaveCount(2);
    await page.getByTestId("ai-use-0").click();
    const s = await state(page);
    expect(s.w).toBe(w + 192);
    expect(s.h).toBe(h);
    expect(s.layers.at(-1)).toMatchObject({ name: "Expansión IA" });
    await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
    expect((await state(page)).w).toBe(w);
  });

  test("quitar fondo: nueva capa sin fondo y la original se oculta", async ({ page }) => {
    const seen = await mockOpenAI(page, () => ({ status: 200, json: { data: [{ b64_json: RED.toString("base64") }] } }));
    await boot(page);
    await createFromHome(page, "Foto");
    await page.evaluate(async (b64) => {
      const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      await (window as any).__studio.useApp.getState().importImage(new File([bin], "retrato.png", { type: "image/png" }));
    }, RED.toString("base64"));
    await connect(page);
    await page.getByTestId("ai-mode-background").click();
    await page.getByTestId("ai-run").click();
    await expect(page.getByTestId("ai-results").locator("figure")).toHaveCount(1);
    expect(seen[0].body).toContain('name="background"');
    expect(seen[0].body).toContain("transparent");
    await page.getByTestId("ai-use-0").click();
    const s = await state(page);
    expect(s.layers.find((l) => l.name === "retrato")?.visible).toBe(false);
    expect(s.layers.at(-1)).toMatchObject({ name: "retrato (sin fondo)", visible: true });
  });

  test("errores: llave rechazada, bloqueo de contenido y cancelar", async ({ page }) => {
    let mode: "auth" | "policy" | "slow" = "auth";
    await page.route("https://api.openai.com/**", async (route) => {
      if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
      if (mode === "slow") {
        await new Promise((r) => setTimeout(r, 4000));
        return route.abort().catch(() => {});
      }
      const body =
        mode === "auth"
          ? { error: { message: "Incorrect API key provided: sk-test-…" } }
          : { error: { message: "Your request was rejected by the safety system" } };
      await route.fulfill({
        status: mode === "auth" ? 401 : 400,
        headers: CORS,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    });
    await boot(page);
    await createFromHome(page, "Foto");
    await connect(page);
    await page.getByTestId("ai-prompt").fill("algo");
    await page.getByTestId("ai-run").click();
    await expect(page.getByTestId("ai-error")).toContainText("rechazó la llave");
    mode = "policy";
    await page.getByTestId("ai-run").click();
    await expect(page.getByTestId("ai-error")).toContainText("políticas de contenido");
    mode = "slow";
    await page.getByTestId("ai-run").click();
    await expect(page.getByTestId("ai-cancel")).toBeVisible();
    await page.getByTestId("ai-cancel").click();
    await expect(page.getByTestId("ai-run")).toBeVisible();
    await expect(page.getByTestId("ai-error")).toHaveCount(0);
  });

  test("ajustes: cambiar de proveedor y de modelo, y quitar la llave", async ({ page }) => {
    const seen = await mockOpenAI(page);
    await boot(page);
    await createFromHome(page, "Foto");
    await connect(page);
    await page.getByTestId("ai-settings-btn").click();
    await page.getByTestId("ai-model").fill("gpt-image-9");
    await page.getByTestId("ai-settings-btn").click();
    await page.getByTestId("ai-prompt").fill("una casa");
    await page.getByTestId("ai-run").click();
    await expect(page.getByTestId("ai-results")).toBeVisible();
    expect(JSON.parse(seen[0].body).model).toBe("gpt-image-9");
    await page.getByTestId("ai-settings-btn").click();
    await page.getByTestId("ai-provider-stability").click();
    await expect(page.getByTestId("ai-connect")).toBeVisible(); // Stability aún sin llave
    await page.getByTestId("ai-provider-openai").click();
    await page.getByTestId("ai-key-clear").click();
    await expect(page.getByTestId("ai-connect")).toBeVisible();
  });

  test("disponible desde Vector, UI/Web y Marca y con el atajo", async ({ page }) => {
    await mockOpenAI(page);
    await boot(page);
    await createFromHome(page, "Foto");
    for (const ws of ["Vector", "UI", "Marca"]) {
      await page.locator("nav.switcher button.ws-tab", { hasText: ws }).click();
      await page.getByTestId("ai-open").click();
      await expect(page.getByTestId("ai-dialog")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("ai-dialog")).toHaveCount(0);
    }
    await page.keyboard.press("Control+Shift+I");
    await expect(page.getByTestId("ai-dialog")).toBeVisible();
  });
});

test.describe("Imagen con IA (escritorio simulado)", () => {
  test("la llave va al llavero y las peticiones por ai_http sin llave", async ({ page }) => {
    await installTauriMock(page, [DROPBOX], [], RED.toString("base64"));
    await boot(page);
    await createFromHome(page, "Foto");
    await connect(page);
    const keys = await page.evaluate(() => (window as any).__aiMock.keys);
    expect(keys).toEqual({ openai: KEY });
    await page.getByTestId("ai-prompt").fill("un faro");
    await page.getByTestId("ai-run").click();
    await expect(page.getByTestId("ai-results").locator("figure")).toHaveCount(1);
    const reqs = await page.evaluate(() => (window as any).__aiMock.requests);
    expect(reqs).toHaveLength(1);
    expect(reqs[0].provider).toBe("openai");
    expect(reqs[0].request.path).toBe("/v1/images/generations");
    expect(JSON.stringify(reqs)).not.toContain(KEY);
    const leak = await page.evaluate((k) => JSON.stringify({ ...localStorage }).includes(k), KEY);
    expect(leak).toBe(false);
    await page.getByTestId("ai-use-0").click();
    expect((await state(page)).layers.at(-1)?.name).toBe("Imagen IA");
  });
});

test.describe("Seleccionar sujeto con IA", () => {
  /** PNG de 64×64 con alfa: transparente a la izquierda y opaco a la derecha. */
  const half = (() => {
    const w = 64;
    const raw = Buffer.alloc((w * 4 + 1) * w);
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) raw.set([200, 30, 30, x < 32 ? 0 : 255], y * (w * 4 + 1) + 1 + x * 4);
    const chunk = (t: string, d: Buffer) => {
      const len = Buffer.alloc(4);
      len.writeUInt32BE(d.length);
      const body = Buffer.concat([Buffer.from(t), d]);
      const crc = Buffer.alloc(4);
      crc.writeUInt32BE(crc32(body));
      return Buffer.concat([len, body, crc]);
    };
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(w, 0);
    ihdr.writeUInt32BE(w, 4);
    ihdr[8] = 8;
    ihdr[9] = 6;
    return Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk("IHDR", ihdr),
      chunk("IDAT", deflateSync(raw)),
      chunk("IEND", Buffer.alloc(0)),
    ]);
  })();
  const mask = (page: Page) =>
    page.evaluate(() => {
      const m = (window as any).__studio.useApp.getState().selMask;
      return m ? { x: m.x, w: m.width } : null;
    });

  test("con IA conectada la transparencia del resultado pasa a ser la selección", async ({ page }) => {
    const errors = await boot(page);
    const seen = await mockOpenAI(page, () => ({ status: 200, json: { data: [{ b64_json: half.toString("base64") }] } }));
    await createFromHome(page, "Foto");
    await addRectLayer(page);
    await page.evaluate(async (k) => {
      await (window as any).__ai.getState().connect("openai", k);
    }, KEY);
    await page.evaluate(async () => {
      await (await import(/* @vite-ignore */ "/src/ai/subjectAi.ts")).selectSubjectAi();
    });
    await expect.poll(() => mask(page)).not.toBeNull();
    const m = (await mask(page))!;
    const w = await page.evaluate(() => (window as any).__studio.useApp.getState().doc.width);
    expect(m.x).toBeGreaterThan(w * 0.4);
    expect(m.x + m.w).toBeGreaterThan(w * 0.95);
    expect(seen.length).toBe(1);
    expect(seen[0].url).toContain("/v1/images/edits");
    expect(errors).toEqual([]);
  });

  test("sin IA conectada no sale nada a la red y usa la selección local", async ({ page }) => {
    const errors = await boot(page);
    const seen = await mockOpenAI(page);
    await createFromHome(page, "Foto");
    await page.evaluate(async () => {
      await (await import(/* @vite-ignore */ "/src/ai/subjectAi.ts")).selectSubjectAi();
    });
    await page.waitForTimeout(500);
    expect(seen.length).toBe(0);
    expect(errors).toEqual([]);
  });
});
