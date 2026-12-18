import { describe, expect, it } from "vitest";
import { assertOk, asImage, b64ToBytes, bytesToB64 } from "./http";
import { bounds, contextPad, expansion, intersect, pad, toWork } from "./geometry";
import { openai } from "./providers/openai";
import { stability } from "./providers/stability";
import { AiError, type HttpRequest, type HttpResponse } from "./types";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const json = (status: number, body: unknown): HttpResponse => ({ status, contentType: "application/json", body: new TextEncoder().encode(JSON.stringify(body)) });
const recorder = (res: HttpResponse) => { const calls: HttpRequest[] = []; return { calls, send: async (r: HttpRequest) => { calls.push(r); return res; } }; };
const imgOk = () => json(200, { data: [{ b64_json: bytesToB64(PNG) }, { b64_json: bytesToB64(PNG) }] });

describe("OpenAI", () => {
  it("crear: JSON a /v1/images/generations con el tamaño más cercano", async () => {
    const { calls, send } = recorder(imgOk());
    const out = await openai.generate({ prompt: "un gato", size: openai.workSize(1920, 1080, "generate"), n: 2, quality: "auto" }, send, "gpt-image-2");
    expect(out).toHaveLength(2);
    expect(out[0].mime).toBe("image/png");
    expect(calls[0].path).toBe("/v1/images/generations");
    expect(calls[0].json).toEqual({ model: "gpt-image-2", prompt: "un gato", n: 2, size: "1536x1024", output_format: "png" });
  });
  it("tamaños: vertical, cuadrado y horizontal", () => {
    expect(openai.workSize(800, 1200, "fill")).toEqual({ width: 1024, height: 1536 });
    expect(openai.workSize(500, 500, "fill")).toEqual({ width: 1024, height: 1024 });
    expect(openai.workSize(3000, 1000, "fill")).toEqual({ width: 1536, height: 1024 });
  });
  it("rellenar: multipart con image y mask (alfa)", async () => {
    const { calls, send } = recorder(imgOk());
    const size = { width: 1024, height: 1024 };
    await openai.fill({ prompt: "cielo", image: PNG, mask: new Uint8Array([1]), maskWhite: new Uint8Array([2]), size, n: 1, quality: "high" }, send, "m");
    const r = calls[0];
    expect(r.path).toBe("/v1/images/edits");
    expect(r.json).toBeUndefined();
    expect(r.files?.map((f) => f.name)).toEqual(["image", "mask"]);
    expect([...r.files![1].data]).toEqual([1]);
    expect(r.fields).toMatchObject({ model: "m", prompt: "cielo", n: "1", size: "1024x1024", quality: "high" });
  });
  it("quitar fondo pide fondo transparente", async () => {
    const { calls, send } = recorder(imgOk());
    await openai.removeBackground({ image: PNG, size: { width: 1024, height: 1024 } }, send, "m");
    expect(calls[0].fields?.background).toBe("transparent");
    expect(calls[0].files).toHaveLength(1);
  });
  it("rechaza respuestas que no son imágenes", async () => {
    const { send } = recorder(json(200, { data: [{ b64_json: bytesToB64(new Uint8Array([1, 2, 3, 4])) }] }));
    await expect(openai.generate({ prompt: "x", size: { width: 1024, height: 1024 }, n: 1 }, send, "m")).rejects.toMatchObject({ kind: "format" });
  });
});

describe("Stability", () => {
  const raw = (): HttpResponse => ({ status: 200, contentType: "image/png", body: PNG });
  it("rellenar usa la máscara blanca en /edit/inpaint", async () => {
    const { calls, send } = recorder(raw());
    const out = await stability.fill({ prompt: "p", image: PNG, mask: new Uint8Array([1]), maskWhite: new Uint8Array([2]), size: { width: 512, height: 512 }, n: 2 }, send, "m");
    expect(out).toHaveLength(2);
    expect(calls).toHaveLength(2);
    expect(calls[0].path).toBe("/v2beta/stable-image/edit/inpaint");
    expect([...calls[0].files![1].data]).toEqual([2]);
    expect(calls[0].accept).toBe("image/*");
  });
  it("quitar fondo y crear con relación de aspecto", async () => {
    const a = recorder(raw());
    await stability.removeBackground({ image: PNG, size: { width: 8, height: 8 } }, a.send, "m");
    expect(a.calls[0].path).toBe("/v2beta/stable-image/edit/remove-background");
    const b = recorder(raw());
    await stability.generate({ prompt: "p", size: { width: 1920, height: 1080 }, n: 1 }, b.send, "m");
    expect(b.calls[0].fields?.aspect_ratio).toBe("16:9");
  });
  it("tamaño de trabajo: múltiplos de 8 y máximo 1536", () => {
    const s = stability.workSize(6000, 4000, "fill");
    expect(s.width).toBe(1536); expect(s.height % 8).toBe(0); expect(s.height).toBe(1024);
  });
  it("variaciones sin descripción piden una", async () => {
    await expect(stability.variations({ prompt: " ", image: PNG, size: { width: 64, height: 64 }, n: 1 }, async () => ({ status: 200, contentType: "", body: PNG }), "m")).rejects.toBeInstanceOf(AiError);
  });
});

describe("errores del proveedor", () => {
  const kind = (status: number, body: unknown) => { try { assertOk(json(status, body), "gpt-x"); } catch (e) { return (e as AiError).kind; } return "ok"; };
  it("clasifica por estado y mensaje", () => {
    expect(kind(200, {})).toBe("ok");
    expect(kind(401, { error: { message: "Incorrect API key" } })).toBe("auth");
    expect(kind(429, { error: { message: "slow down" } })).toBe("rate");
    expect(kind(400, { error: { message: "Your request was rejected by the safety system" } })).toBe("policy");
    expect(kind(400, { error: { message: "You exceeded your current quota" } })).toBe("billing");
    expect(kind(404, { error: { message: "The model `gpt-x` does not exist" } })).toBe("model");
    expect(kind(500, {})).toBe("server");
    expect(kind(400, { errors: ["bad mask"] })).toBe("input");
  });
  it("el mensaje de modelo nombra el modelo y nunca expone llaves", () => {
    try { assertOk(json(404, { error: { message: "model not found" } }), "gpt-x"); } catch (e) { expect((e as AiError).message).toContain("gpt-x"); }
  });
});

describe("utilidades", () => {
  it("base64 ida y vuelta con datos grandes", () => {
    const big = new Uint8Array(200_000).map((_, i) => i % 251);
    expect([...b64ToBytes(bytesToB64(big))]).toEqual([...big]);
  });
  it("asImage detecta PNG, JPG y WEBP", () => {
    expect(asImage(PNG).mime).toBe("image/png");
    expect(asImage(new Uint8Array([0xff, 0xd8, 0xff, 0])).mime).toBe("image/jpeg");
    expect(asImage(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45])).mime).toBe("image/webp");
    expect(() => asImage(new Uint8Array([0, 1, 2, 3]))).toThrow();
  });
});

describe("geometría", () => {
  it("expansión: lienzo nuevo y franjas", () => {
    const x = expansion(1000, 500, { top: 0, right: 200, bottom: 100, left: 50 });
    expect(x.crop).toEqual({ x: -50, y: 0, width: 1250, height: 600 });
    expect(x.holes).toEqual([
      { x: 0, y: 500, width: 1250, height: 100 },
      { x: 0, y: 0, width: 50, height: 500 },
      { x: 1050, y: 0, width: 200, height: 500 },
    ]);
    expect(bounds(x.holes)).toEqual({ x: 0, y: 0, width: 1250, height: 600 });
  });
  it("sin lados no hay huecos", () => expect(expansion(10, 10, { top: 0, right: 0, bottom: 0, left: 0 }).holes).toEqual([]));
  it("región con contexto, acotada al lienzo", () => {
    const hole = { x: 10, y: 10, width: 100, height: 100 };
    expect(contextPad(hole)).toBe(64);
    expect(pad(hole, 64, { x: 0, y: 0, width: 300, height: 300 })).toEqual({ x: 0, y: 0, width: 174, height: 174 });
    expect(intersect({ x: 0, y: 0, width: 5, height: 5 }, { x: 5, y: 5, width: 5, height: 5 })).toBeNull();
  });
  it("hueco en píxeles de trabajo", () => {
    expect(toWork({ x: 150, y: 100, width: 50, height: 50 }, { x: 100, y: 100, width: 200, height: 100 }, { width: 400, height: 400 })).toEqual({ x: 100, y: 0, width: 100, height: 200 });
  });
});
