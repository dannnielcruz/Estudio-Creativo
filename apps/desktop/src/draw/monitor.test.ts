import { describe, expect, it, vi } from "vitest";
import { createMirror } from "./mirror";

const tick = () => new Promise((r) => setTimeout(r, 0));

describe("monitor externo", () => {
  it("manda un fotograma a la vez y se queda con el último", async () => {
    const frames: string[] = [];
    let release = () => {};
    let n = 0;
    const m = createMirror(
      async (action, data) => {
        if (action === "frame") { frames.push(data!); await new Promise<void>((r) => (release = r)); }
        return true;
      },
      () => String(++n),
      () => {},
    );
    await m.start();
    m.changed(); m.changed(); m.changed();
    expect(frames).toEqual(["1"]);
    release(); await tick();
    expect(frames).toEqual(["1", "2"]);
  });

  it("sin monitor no arranca, y si se pierde avisa una vez y deja de enviar", async () => {
    expect(await createMirror(async () => false, () => "x", () => {}).start()).toBe(false);
    const lost = vi.fn(), send = vi.fn(async (action: string) => action !== "frame");
    const m = createMirror(send, () => "x", lost);
    await m.start(); await tick();
    m.changed(); await tick();
    expect(lost).toHaveBeenCalledTimes(1);
    expect(send.mock.calls.filter(([a]) => a === "frame")).toHaveLength(1);
  });
});
