import { beforeAll, describe, expect, it, vi } from "vitest";
import { formatKeys, matches, typing } from "./keys";

const mem = new Map<string, string>();
vi.stubGlobal("document", { createElement: () => ({ getContext: () => null, style: {} }), documentElement: { dataset: {} }, addEventListener() {} });
vi.stubGlobal("localStorage", { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) });
vi.stubGlobal("window", { addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), localStorage: globalThis.localStorage });
vi.stubGlobal("navigator", { platform: "Win32", userAgent: "test" });

const ev = (o: Partial<KeyboardEvent>) => ({ key: "", code: "", metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...o }) as KeyboardEvent;

describe("combinaciones", () => {
  it("mod acepta Ctrl o ⌘ y exige el resto de modificadores exactos", () => {
    expect(matches(ev({ key: "f", ctrlKey: true }), "mod+f")).toBe(true);
    expect(matches(ev({ key: "f", metaKey: true }), "mod+f")).toBe(true);
    expect(matches(ev({ key: "f" }), "mod+f")).toBe(false);
    expect(matches(ev({ key: "F", ctrlKey: true, shiftKey: true }), "mod+f")).toBe(false);
  });
  it("corchetes, barra y dígitos se reconocen por posición de tecla (aunque Mayús/Alt cambien el carácter)", () => {
    expect(matches(ev({ key: "}", code: "BracketRight", ctrlKey: true, shiftKey: true }), "mod+shift+]")).toBe(true);
    expect(matches(ev({ key: "?", code: "Slash", ctrlKey: true }), "mod+/")).toBe(true);
    expect(matches(ev({ key: "¡", code: "Digit1", ctrlKey: true, altKey: true }), "mod+alt+1")).toBe(true);
    expect(matches(ev({ key: "!", code: "Digit1", shiftKey: true }), "shift+1")).toBe(true);
  });
  it("nombres de tecla", () => {
    expect(matches(ev({ key: " " }), "space")).toBe(true);
    expect(matches(ev({ key: "ArrowLeft", shiftKey: true }), "shift+left")).toBe(true);
    expect(matches(ev({ key: "Delete" }), "del")).toBe(true);
  });
  it("se muestran según la plataforma", () => {
    expect(formatKeys("mod+shift+z")).toBe("Ctrl+Mayús+Z");
    expect(formatKeys("mod+/")).toBe("Ctrl+/");
    expect(formatKeys("space")).toBe("Ctrl+Espacio".replace("Ctrl+", ""));
    vi.stubGlobal("navigator", { platform: "MacIntel", userAgent: "test" });
    expect(formatKeys("mod+shift+z")).toBe("⇧⌘Z");
    expect(formatKeys("mod+alt+1")).toBe("⌥⌘1");
    vi.stubGlobal("navigator", { platform: "Win32", userAgent: "test" });
  });
});

describe("lista de atajos", () => {
  let SHORTCUTS: typeof import("./defs").SHORTCUTS;
  beforeAll(async () => { ({ SHORTCUTS } = await import("./defs")); });
  it("no repite una misma combinación dentro de un modo (ni con los de todos los modos)", () => {
    const seen = new Map<string, string>(); const dups: string[] = [];
    for (const s of SHORTCUTS) for (const k of s.keys.split(" / ")) {
      for (const scope of s.ws === "global" ? ["*"] : [s.ws]) {
        const key = `${scope}:${k}`; if (seen.has(key) && seen.get(key) !== s.label) dups.push(`${key} (${seen.get(key)} / ${s.label})`); seen.set(key, s.label);
      }
    }
    // Una combinación global tampoco puede repetirse dentro de un modo.
    const globals = new Set(SHORTCUTS.filter((s) => s.ws === "global").flatMap((s) => s.keys.split(" / ")));
    for (const s of SHORTCUTS) if (s.ws !== "global") for (const k of s.keys.split(" / ")) if (globals.has(k)) dups.push(`${s.ws}:${k} choca con un atajo global`);
    expect(dups).toEqual([]);
  });
  it("todos los modos con herramientas están cubiertos", () => {
    for (const ws of ["foto", "vector", "video", "motion", "ui", "revelado"]) expect(SHORTCUTS.some((s) => s.ws === ws)).toBe(true);
  });
});

describe("qué teclas se queda el control con el foco", () => {
  const el = (tagName: string, type = "") => ({ tagName, type, isContentEditable: false }) as unknown as EventTarget;
  const key = (k: string, ctrlKey = false, code = "") => ({ key: k, code, ctrlKey, metaKey: false, shiftKey: false, altKey: false }) as KeyboardEvent;

  it("un campo donde se escribe se queda con todo", () => {
    expect(typing(el("INPUT", "number"), key("z", true))).toBe(true);
    expect(typing(el("TEXTAREA"), key("z", true))).toBe(true);
  });
  it("un deslizador, una casilla o una lista no tapan los atajos", () => {
    for (const t of [el("INPUT", "range"), el("INPUT", "checkbox"), el("SELECT")]) expect(typing(t, key("z", true))).toBe(false);
    expect(typing(el("INPUT", "range"), key("b"))).toBe(false);
    expect(typing(el("INPUT", "range"), key("ArrowLeft"))).toBe(true);
    expect(typing(el("SELECT"), key("b"))).toBe(true);
  });
  it("acepta teclados que no mandan `code`", () => {
    expect(matches(key(".", true), "mod+.")).toBe(true);
  });
});
