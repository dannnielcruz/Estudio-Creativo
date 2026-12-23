/** Envío de fotogramas al monitor externo, sin nada de la interfaz (para poder probarlo). */
export type Send = (action: "start" | "frame" | "stop", data?: string) => Promise<boolean>;

/** Envía como mucho un fotograma a la vez: si llegan cambios mientras tanto, solo se manda el último. */
export function createMirror(send: Send, grab: () => string | null, onLost: () => void) {
  let busy = false, again = false, on = false;
  const push = async () => {
    if (!on) return;
    if (busy) { again = true; return; }
    busy = true;
    try {
      const data = grab();
      if (data && !(await send("frame", data))) { on = false; onLost(); }
    } catch { on = false; onLost(); }
    busy = false;
    if (again) { again = false; void push(); }
  };
  return {
    async start() {
      on = await send("start").catch(() => false);
      if (on) void push();
      return on;
    },
    changed: () => void push(),
    stop() { on = false; void send("stop").catch(() => false); },
  };
}

