import { afterEach, describe, expect, it, vi } from "vitest";
import { setFont } from "./canvasFont";

/** DOM mínimo: basta para saber si el lienzo está conectado en el momento de fijar la letra. */
function fakeDom() {
  const hosts: { isConnected: boolean; children: Set<FakeCanvas> }[] = [];
  class FakeCanvas {
    parent: (typeof hosts)[number] | null = null;
    get isConnected() { return !!this.parent; }
    remove() { this.parent?.children.delete(this); this.parent = null; }
  }
  const createElement = () => {
    const host = {
      isConnected: false, children: new Set<FakeCanvas>(), style: { cssText: "" }, setAttribute() {},
      appendChild(c: FakeCanvas) { this.children.add(c); c.parent = this; },
    };
    hosts.push(host);
    return host;
  };
  vi.stubGlobal("HTMLCanvasElement", FakeCanvas);
  vi.stubGlobal("document", { createElement, body: { appendChild: (h: { isConnected: boolean }) => { h.isConnected = true; } } });
  return { hosts, FakeCanvas };
}

function context(canvas: { isConnected: boolean }, fail = false) {
  const seen: boolean[] = [];
  const ctx = { canvas, set font(_: string) { seen.push(canvas.isConnected); if (fail) throw new Error("letra"); } };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, seen };
}

afterEach(() => vi.unstubAllGlobals());

describe("setFont", () => {
  it("conecta el lienzo mientras fija la letra y lo retira al terminar", () => {
    const { hosts, FakeCanvas } = fakeDom();
    for (let i = 0; i < 500; i++) {
      const canvas = new FakeCanvas(), { ctx, seen } = context(canvas);
      setFont(ctx, "10px 'Tw Cen MT'");
      expect(seen).toEqual([true]);
      expect(canvas.isConnected).toBe(false);
    }
    expect(hosts).toHaveLength(1);
    expect(hosts[0].children.size).toBe(0);
  });

  it("lo retira también si falla", () => {
    const { FakeCanvas } = fakeDom();
    const canvas = new FakeCanvas();
    expect(() => setFont(context(canvas, true).ctx, "x")).toThrow("letra");
    expect(canvas.isConnected).toBe(false);
  });

  it("no mueve un lienzo que ya está en la página", () => {
    const { hosts, FakeCanvas } = fakeDom();
    const canvas = new FakeCanvas();
    const screen = { isConnected: true, children: new Set([canvas]) };
    canvas.parent = screen;
    setFont(context(canvas).ctx, "10px serif");
    expect(canvas.parent).toBe(screen);
    expect(hosts).toHaveLength(0);
  });

  it("nadie fija la letra de un lienzo por su cuenta", () => {
    const sources = import.meta.glob<string>(["./**/*.{ts,tsx}", "!./**/*.test.{ts,tsx}", "!./canvasFont.ts"], {
      query: "?raw",
      import: "default",
      eager: true,
    });
    expect(Object.keys(sources).length).toBeGreaterThan(100);
    expect(Object.keys(sources).filter((p) => /(?<!style)\.font\s*=(?!=)/.test(sources[p]))).toEqual([]);
  });
});
