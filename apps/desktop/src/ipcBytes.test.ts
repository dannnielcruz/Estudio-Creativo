import { afterEach, describe, expect, it, vi } from "vitest";
import { CHUNK, invokeBytes } from "./ipcBytes";

const calls: { cmd: string; args: any; headers?: Record<string, string> }[] = [];
let fail = "";
vi.mock("@tauri-apps/api/core", () => ({
  invoke: async (cmd: string, args: any, opts?: { headers?: Record<string, string> }) => {
    calls.push({ cmd, args, headers: opts?.headers });
    if (cmd === fail) throw "sin espacio";
    return cmd === "stage_begin" ? "id1" : "ok";
  },
}));
const device = (userAgent: string) => {
  vi.stubGlobal("window", { __TAURI_INTERNALS__: {} });
  vi.stubGlobal("navigator", { userAgent });
};
afterEach(() => {
  calls.length = 0;
  fail = "";
  vi.unstubAllGlobals();
});

describe("invokeBytes", () => {
  const data = Uint8Array.from({ length: CHUNK * 2 + 3 }, (_, i) => (i * 7) % 256);

  it("en Mac y Windows manda los bytes en el cuerpo", async () => {
    device("Macintosh");
    await invokeBytes("content_write", data, { "x-uri": "a" });
    expect(calls).toEqual([{ cmd: "content_write", args: data, headers: { "x-uri": "a" } }]);
  });

  it("en Android los manda por trozos en base64 y llegan idénticos", async () => {
    device("Linux; Android 14");
    await invokeBytes("content_write", data, { "x-uri": "a" });
    const chunks = calls.filter((c) => c.cmd === "stage_chunk");
    expect(chunks.map((c) => c.args.offset)).toEqual([0, CHUNK, CHUNK * 2]);
    const sent = chunks.flatMap((c) => Array.from(atob(c.args.data), (x) => x.charCodeAt(0)));
    expect(sent).toEqual(Array.from(data));
    const last = calls.find((c) => c.cmd === "content_write")!;
    expect(last.args.length).toBe(0);
    expect(last.headers).toEqual({ "x-uri": "a", "x-staged": "id1", "x-staged-size": String(data.length) });
  });

  it("si un trozo falla no llega a escribir el archivo y limpia el envío", async () => {
    device("Linux; Android 14");
    fail = "stage_chunk";
    await expect(invokeBytes("content_write", data)).rejects.toBe("sin espacio");
    expect(calls.map((c) => c.cmd)).toEqual(["stage_begin", "stage_chunk", "stage_drop"]);
  });
});
