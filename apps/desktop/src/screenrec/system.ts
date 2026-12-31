/** Qué permite grabar cada sistema (ADR 0128). Pura, para probarla sin equipo. */
export type System = "windows" | "mac" | "android" | "web" | "none";

export interface Support {
  system: System;
  /** ¿Se puede grabar la pantalla? */
  screen: boolean;
  /** ¿Lo graba la app con su propio grabador, y no la vista web? */
  own: boolean;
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
    system: "android", screen: true, own: true, computerSound: true, maxSeconds: 15 * MIN,
    choose: "La tablet te pedirá permiso. En Android 14 o posterior eliges toda la pantalla o una sola app; antes, se graba toda la pantalla.",
    soundNote: "Algunas apps no dejan grabar su sonido; de ellas se graba solo la imagen.",
  };
  if (inApp && /Mac/i.test(ua)) return {
    system: "mac", screen: true, own: true, computerSound: true, maxSeconds: 30 * MIN,
    choose: "Elige qué pantalla o ventana se graba. La primera vez, el Mac pide el permiso de grabación de pantalla.",
    soundNote: "Se graba lo que suene en el Mac mientras dura la toma. Necesita macOS 13 o posterior.",
  };
  const mac = /Mac/i.test(ua), windows = /Windows/i.test(ua);
  const system: System = !hasDisplayMedia ? "none" : mac ? "mac" : windows ? "windows" : "web";
  return {
    system, screen: hasDisplayMedia, own: false, computerSound: hasDisplayMedia && !mac, maxSeconds: 30 * MIN,
    choose: "Al pulsar Grabar, el sistema te deja elegir qué pantalla o ventana se graba.",
    soundNote: mac
      ? "El navegador no entrega aquí el sonido del equipo: graba tu voz con el micrófono."
      : "En la ventana que se abre, activa «Compartir audio». Windows lo ofrece al compartir toda la pantalla; al elegir una sola ventana puede no aparecer.",
  };
}

/** Qué hacer si el sistema no dejó grabar. */
export function screenError(e: unknown, system: System): string {
  const name = (e as { name?: string })?.name;
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "No se eligió nada para grabar. Pulsa Grabar y elige una pantalla o ventana.";
  }
  if (name === "NotReadableError") return "El sistema no pudo capturar la pantalla. Cierra otras apps que la estén grabando y vuelve a intentarlo.";
  return "No se pudo grabar la pantalla en este equipo.";
}
