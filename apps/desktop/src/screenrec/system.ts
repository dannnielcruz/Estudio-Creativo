/** Qué permite grabar cada sistema (ADR 0128). Pura, para probarla sin equipo. */
export type System = "windows" | "mac" | "android" | "web" | "none";

export interface Support {
  system: System;
  /** ¿Se puede grabar la pantalla? */
  screen: boolean;
  /** ¿Puede entregar el sonido del equipo? */
  computerSound: boolean;
  /** Qué pasa al pulsar «Grabar»: quién deja elegir lo que se graba. */
  choose: string;
  soundNote: string;
  maxSeconds: number;
}

const MIN = 60;

export function support(ua: string, inApp: boolean, hasDisplayMedia: boolean): Support {
  if (inApp && /Android/i.test(ua)) return {
    system: "android", screen: true, computerSound: true, maxSeconds: 15 * MIN,
    choose: "La tablet te pedirá permiso. En Android 14 o posterior eliges toda la pantalla o una sola app; antes, se graba toda la pantalla.",
    soundNote: "Algunas apps no dejan grabar su sonido; de ellas se graba solo la imagen.",
  };
  const mac = /Mac/i.test(ua), windows = /Windows/i.test(ua);
  const system: System = !hasDisplayMedia ? "none" : mac ? "mac" : windows ? "windows" : "web";
  return {
    system, screen: hasDisplayMedia, computerSound: hasDisplayMedia && !mac, maxSeconds: 30 * MIN,
    choose: mac
      ? "Al pulsar Grabar, el Mac te deja elegir qué pantalla o ventana se graba."
      : "Al pulsar Grabar, el sistema te deja elegir qué pantalla o ventana se graba.",
    soundNote: mac
      ? "El Mac no entrega el sonido del equipo a la app: graba tu voz con el micrófono."
      : "En la ventana que se abre, activa «Compartir audio». Windows lo ofrece al compartir toda la pantalla; al elegir una sola ventana puede no aparecer.",
  };
}

/** Qué hacer si el sistema no dejó grabar. */
export function screenError(e: unknown, system: System): string {
  const name = (e as { name?: string })?.name;
  if (name === "NotAllowedError" || name === "SecurityError") {
    if (system === "mac") return "No se grabó nada. Si no apareció la ventana para elegir, activa Estudio Creativo en Ajustes del Sistema → Privacidad y seguridad → Grabación de pantalla y vuelve a abrir la app.";
    return "No se eligió nada para grabar. Pulsa Grabar y elige una pantalla o ventana.";
  }
  if (name === "NotReadableError") return "El sistema no pudo capturar la pantalla. Cierra otras apps que la estén grabando y vuelve a intentarlo.";
  return "No se pudo grabar la pantalla en este equipo.";
}
