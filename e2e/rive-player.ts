// Reproductor OFICIAL de Rive (@rive-app/canvas-advanced-single) para comprobar que los .riv que exporta la app abren y se ven igual.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import type { BrowserContext, Page } from "@playwright/test";

const dir = dirname(createRequire(import.meta.url).resolve("@rive-app/canvas-advanced-single"));

export interface PlayerInfo {
  width: number;
  height: number;
  machines: number;
  animations: number;
}

export async function openRive(context: BrowserContext, riv: Buffer): Promise<{ page: Page; info: PlayerInfo }> {
  const page = await context.newPage();
  await page.route("http://rive.test/**", (r) => {
    const path = new URL(r.request().url()).pathname;
    if (path === "/") return r.fulfill({ contentType: "text/html", body: "<!doctype html><body style='margin:0'><canvas id=c></canvas>" });
    return r.fulfill({ contentType: "text/javascript", body: readFileSync(join(dir, path)) });
  });
  await page.goto("http://rive.test/");
  const info = await page.evaluate(
    async (bytes) => {
      const Rive = (await import(/* @vite-ignore */ "/canvas_advanced_single.mjs" as string)).default;
      const rive = await Rive();
      const file = await rive.load(new Uint8Array(bytes));
      if (!file) throw new Error("El reproductor oficial no abre el archivo");
      const ab = file.defaultArtboard(),
        b = ab.bounds;
      const canvas = document.getElementById("c") as HTMLCanvasElement;
      canvas.width = b.maxX - b.minX;
      canvas.height = b.maxY - b.minY;
      const renderer = rive.makeRenderer(canvas);
      const machine = ab.stateMachineCount() ? new rive.StateMachineInstance(ab.stateMachineByIndex(0), ab) : null;
      const advance = (dt: number) => (machine ? machine.advanceAndApply(dt) : ab.advance(dt));
      const w = window as any;
      w.advance = (seconds: number) => {
        const n = Math.max(1, Math.round(seconds * 60));
        for (let i = 0; i < n; i++) advance(seconds / n);
      };
      w.pointer = (type: "Down" | "Up" | "Move", x: number, y: number) => {
        machine[`pointer${type}`](x, y, 0);
        advance(0);
      };
      w.draw = () =>
        new Promise<void>((done) =>
          rive.requestAnimationFrame(() => {
            renderer.clear();
            renderer.save();
            ab.draw(renderer);
            renderer.restore();
            rive.resolveAnimationFrame();
            setTimeout(done, 60);
          }),
        );
      w.advance(0);
      return { width: canvas.width, height: canvas.height, machines: ab.stateMachineCount(), animations: ab.animationCount() };
    },
    [...riv],
  );
  return { page, info };
}

export const advance = (p: Page, seconds: number) => p.evaluate((s) => (window as any).advance(s), seconds);
export const click = (p: Page, x: number, y: number) =>
  p.evaluate(
    ([x, y]) => {
      (window as any).pointer("Down", x, y);
      (window as any).pointer("Up", x, y);
    },
    [x, y] as const,
  );
export const hover = (p: Page, x: number, y: number) => p.evaluate(([x, y]) => (window as any).pointer("Move", x, y), [x, y] as const);

/** El fotograma actual del reproductor como PNG (data URL). */
export const frame = (p: Page): Promise<string> =>
  p.evaluate(async () => {
    await (window as any).draw();
    return (document.getElementById("c") as HTMLCanvasElement).toDataURL();
  });

/** Fracción de píxeles que difieren claramente entre dos PNG del mismo tamaño, y el color en los puntos pedidos del primero. */
export const compare = (p: Page, a: string, b: string): Promise<number> =>
  p.evaluate(
    async ([a, b]) => {
      const read = async (src: string) => {
        const img = new Image();
        img.src = src;
        await img.decode();
        const c = document.createElement("canvas");
        c.width = img.width;
        c.height = img.height;
        const ctx = c.getContext("2d")!;
        ctx.drawImage(img, 0, 0);
        return ctx.getImageData(0, 0, c.width, c.height);
      };
      const [x, y] = [await read(a), await read(b)];
      if (x.width !== y.width || x.height !== y.height) return 1;
      let off = 0;
      for (let i = 0; i < x.data.length; i += 4) if ([0, 1, 2].some((k) => Math.abs(x.data[i + k] - y.data[i + k]) > 40)) off++;
      return off / (x.width * x.height);
    },
    [a, b] as const,
  );
