/** `project_run` solo ejecuta lo declarado, con los argumentos de su contrato (ADR 0112). */
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { SCHEMAS } from "./actionSchemas";

const mem = new Map<string, string>();
vi.stubGlobal("document", { createElement: () => ({ getContext: () => null, style: {} }), documentElement: { dataset: {} }, addEventListener() {} });
vi.stubGlobal("localStorage", { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) });
vi.stubGlobal("window", { addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), localStorage: globalThis.localStorage });
vi.stubGlobal("navigator", { platform: "test", userAgent: "test" });

let agent: typeof import("./actions");
beforeAll(async () => {
  agent = await import("./actions");
});

describe("funciones para agentes", () => {
  it("cada función declarada tiene contrato y no hay contratos sueltos", () => {
    expect(Object.keys(SCHEMAS).sort()).toEqual(Object.keys(agent.ACTIONS).sort());
  });

  it("no entra nada fuera de la lista", () => {
    const outside = [
      "toString", "constructor", "__proto__", "ejecutar_comando", "shell", "eval", "archivo.abrir", "archivo.guardar", "archivo.listar",
      "publicar", "redes.publicar", "contenido.publicar", "cuenta.cambiar", "nube.subir", "ia.generar-imagen", "ia.quitar-fondo", "imagen.funcion-nueva",
    ];
    for (const name of outside) expect(() => agent.parseAction(name, {}), name).toThrow("No existe esa función");
  });

  it("ninguna función admite argumentos de más ni algo que no sea un objeto", () => {
    for (const [name, schema] of Object.entries(SCHEMAS)) {
      const extra = schema.safeParse({ script: "alert(1)" });
      expect(extra.success, name).toBe(false);
      expect(JSON.stringify(extra.error?.issues), name).toContain("unrecognized_keys");
      for (const bad of ["x", 1, null, []]) expect(schema.safeParse(bad).success, `${name} ${JSON.stringify(bad)}`).toBe(false);
    }
  });

  it("rechaza tipos y rangos fuera del contrato antes de ejecutar", () => {
    const bad: [string, Record<string, unknown>][] = [
      ["imagen.tamano", { op: "image", width: 1e9, height: 10 }],
      ["imagen.filtro", { filter: "no-existe" }],
      ["imagen.pintar", { strokes: [{ points: [{ x: 0, y: 0, z: 1 }] }] }],
      ["seleccion.crear", { shape: "rect", x: "0" }],
      ["vector.combinar", { layerIds: "todas", op: "union" }],
      ["video.golpes", { every: 1.5e3 }],
      ["proyecto.nuevo", { background: "url(https://ejemplo)" }],
    ];
    for (const [name, params] of bad) expect(() => agent.parseAction(name, params), name).toThrow(`Argumentos de «${name}»`);
    expect(agent.parseAction("imagen.tamano", { op: "image", width: 10, height: 10 })).toEqual({ op: "image", width: 10, height: 10 });
  });

  it("el catálogo publica el contrato de cada función", () => {
    for (const entry of agent.catalog()) expect(entry.schema).toMatchObject({ type: "object", additionalProperties: false });
  });
});

it("la guía del paquete de copia trae un ejemplo válido de cada función", () => {
  const guide = readFileSync(new URL("../../../../tools/copia/GUIA.md", import.meta.url), "utf8");
  const examples = guide.split("```jsonl\n")[1]!.split("```")[0]!.trim().split("\n").map((l) => JSON.parse(l) as { action: string; params: unknown });
  for (const { action, params } of examples) expect(() => agent.parseAction(action, params), action).not.toThrow();
  expect([...new Set(examples.map((e) => e.action))].sort()).toEqual(Object.keys(SCHEMAS).sort());
});
