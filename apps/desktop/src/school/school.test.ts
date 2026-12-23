import { beforeAll, describe, expect, it, vi } from "vitest";
import type { COURSES as C } from "./courses";

const mem = new Map<string, string>();
vi.stubGlobal("document", {
  createElement: () => ({ getContext: () => null, style: {} }),
  documentElement: { dataset: {} },
  addEventListener() {},
});
vi.stubGlobal("localStorage", {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
});
vi.stubGlobal("window", {
  addEventListener() {},
  matchMedia: () => ({ matches: false, addEventListener() {} }),
  localStorage: globalThis.localStorage,
});
vi.stubGlobal("navigator", { platform: "test", userAgent: "test" });

let COURSES: typeof C;
beforeAll(async () => {
  ({ COURSES } = await import("./courses"));
});

describe("escuela: integridad del contenido", () => {
  it("ids únicos de curso y lección", () => {
    const ids = COURSES.flatMap((c) => [c.id, ...c.lessons.map((l) => l.id)]);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("toda lección tiene teoría, pasos con pista y resumen", () => {
    for (const c of COURSES)
      for (const l of c.lessons) {
        expect(l.theory.length, l.id).toBeGreaterThan(0);
        expect(l.recap.length, l.id).toBeGreaterThan(0);
        expect(l.steps.length, l.id).toBeGreaterThanOrEqual(3);
        const sid = l.steps.map((s) => s.id);
        expect(new Set(sid).size, l.id).toBe(sid.length);
        for (const s of l.steps) {
          expect(s.say.length, `${l.id}/${s.id}`).toBeGreaterThan(5);
          expect(s.hint.length, `${l.id}/${s.id}`).toBeGreaterThan(5);
        }
      }
  });
});

describe("escuela: metas", () => {
  it("cada meta lleva a una ruta y a lecciones que existen", async () => {
    const { GOALS } = await import("./goals");
    const { TRACKS } = await import("./courses");
    for (const g of GOALS) {
      const t = TRACKS.find((x) => x.id === g.track)!;
      const ids = t.courses.flatMap((c) => c.lessons.map((l) => l.id));
      expect(ids, g.id).toContain(g.start);
      expect(ids, g.id).toContain(g.advanced);
    }
  });
});
