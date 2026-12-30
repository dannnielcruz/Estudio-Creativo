/**
 * Funciones OpenType en el lienzo. El lienzo no tiene `font-feature-settings`, así que por cada combinación se
 * registra una familia propia con las mismas letras y las funciones pedidas en su definición.
 */
import { featureSettings, primaryFamily } from "@estudio/document";
import interLatin from "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url";
import interExt from "@fontsource-variable/inter/files/inter-latin-ext-wght-normal.woff2?url";
import interLatinItalic from "@fontsource-variable/inter/files/inter-latin-wght-italic.woff2?url";
import interExtItalic from "@fontsource-variable/inter/files/inter-latin-ext-wght-italic.woff2?url";
import { storedFont } from "./projectFonts";
import { runningInTauri } from "./platform";

const LATIN = "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD";
const EXT = "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF";

export interface OtUse { family: string; features: string; bold: boolean; italic: boolean }

const loaded = new Map<string, string>();
const pending = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();
export const onOtFontLoaded = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

const keyOf = (u: OtUse) => `${u.family}|${u.features}|${u.bold ? 1 : 0}|${u.italic ? 1 : 0}`;
const aliasOf = (family: string, features: string) => `ot ${family.replace(/["'\\]/g, "")} ${features}`;

/** La lista de familias CSS con la variante puesta delante, si ya está lista; si no, la original (y la prepara). */
export function otFamily(css: string, features: string, bold: boolean, italic: boolean): string {
  const family = features ? primaryFamily(css) : null;
  if (!family) return css;
  const use = { family, features, bold, italic };
  const alias = loaded.get(keyOf(use));
  if (alias) return `"${alias}", ${css}`;
  void loadOtFont(use);
  return css;
}

async function installed(family: string, bold: boolean, italic: boolean): Promise<ArrayBuffer | null> {
  try {
    if (runningInTauri()) {
      const { invoke } = await import("@tauri-apps/api/core");
      const { extractFace } = await import("@estudio/document");
      const all = new Uint8Array(await invoke<ArrayBuffer>("font_file", { family, bold, italic }));
      const face = extractFace(all.subarray(4), new DataView(all.buffer, all.byteOffset, 4).getUint32(0, true));
      return face ? face.slice().buffer : null;
    }
    const query = (window as unknown as { queryLocalFonts?: () => Promise<{ family: string; style: string; blob(): Promise<Blob> }[]> }).queryLocalFonts;
    const hit = (await query?.call(window))?.find((f) => f.family.toLowerCase() === family.toLowerCase() && /bold|negrita/i.test(f.style) === bold && /italic|oblique|cursiva/i.test(f.style) === italic);
    return hit ? await (await hit.blob()).arrayBuffer() : null;
  } catch { return null; }
}

async function sources(u: OtUse): Promise<{ source: string | ArrayBuffer; range?: string; weight: string }[]> {
  if (/^inter( variable)?$/i.test(u.family)) {
    const files = u.italic ? [interLatinItalic, interExtItalic] : [interLatin, interExt];
    return files.map((url, i) => ({ source: `url("${url}")`, range: i ? EXT : LATIN, weight: "100 900" }));
  }
  const weight = u.bold ? "700" : "400";
  const bytes = (await installed(u.family, u.bold, u.italic)) ?? (await storedFont(u))?.bytes.slice().buffer ?? null;
  if (bytes) return [{ source: bytes, weight }];
  // Último recurso: la fuente del equipo por su nombre completo.
  const style = [u.bold && "Bold", u.italic && "Italic"].filter(Boolean).join(" ");
  return [{ source: `local("${[u.family, style].filter(Boolean).join(" ").replace(/"/g, "")}")`, weight }];
}

export function loadOtFont(u: OtUse): Promise<void> {
  const key = keyOf(u);
  let p = pending.get(key);
  if (p) return p;
  p = (async () => {
    const alias = aliasOf(u.family, u.features);
    try {
      for (const s of await sources(u)) {
        const face = new FontFace(alias, s.source, { weight: s.weight, style: u.italic ? "italic" : "normal", featureSettings: featureSettings(u.features), ...(s.range ? { unicodeRange: s.range } : {}) });
        await face.load();
        document.fonts.add(face);
      }
      loaded.set(key, alias);
      listeners.forEach((f) => f());
    } catch { /* tipografía que el motor no acepta: se ve sin esas funciones */ }
  })();
  pending.set(key, p);
  return p;
}
