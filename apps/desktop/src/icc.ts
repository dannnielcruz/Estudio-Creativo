import { create } from "zustand";
import { INTENT_RELATIVE_COLORIMETRIC, TYPE_CMYK_8, TYPE_RGB_8, cmsFLAGS_BLACKPOINTCOMPENSATION, cmsInfoDescription, instantiate, type Lcms } from "lcms-wasm";
import wasmUrl from "lcms-wasm/dist/lcms.wasm?url";
import { useApp } from "./store";
import { pickFiles } from "./platform";

/**
 * Perfil CMYK (ICC) que carga la persona usuaria (FOGRA39, SWOP, el de su imprenta…). Con él la prueba de color, la
 * lectura CMYK y el TIFF usan LittleCMS (conversión real, intención relativa con compensación de punto negro);
 * sin él se usa la aproximación de `@estudio/document/cmyk`.
 */
export interface IccProfile { name: string; bytes: Uint8Array }

interface IccState {
  profile: IccProfile | null;
  /** El motor (WASM) está cargado y las conversiones están listas para este perfil. */
  ready: boolean;
  loadFile(file: File): Promise<boolean>;
  clear(): void;
}

let lcmsP: Promise<Lcms> | null = null;
export function ensureLcms(): Promise<Lcms> {
  return (lcmsP ??= instantiate({ locateFile: () => wasmUrl }));
}

interface Xf { toCmyk: number; toRgb: number; profile: number; srgb: number }
let xf: Xf | null = null;
let lcms: Lcms | null = null;

function dispose() {
  if (!xf || !lcms) { xf = null; return; }
  lcms.cmsDeleteTransform(xf.toCmyk); lcms.cmsDeleteTransform(xf.toRgb);
  lcms.cmsCloseProfile(xf.profile); lcms.cmsCloseProfile(xf.srgb);
  xf = null;
}

function build(l: Lcms, bytes: Uint8Array): string {
  const prof = l.cmsOpenProfileFromMem(bytes, bytes.byteLength);
  if (!prof) throw new Error("No es un perfil ICC válido.");
  if (l.cmsGetColorSpaceASCII(prof) !== "CMYK") { l.cmsCloseProfile(prof); throw new Error("El perfil no es CMYK."); }
  const srgb = l.cmsCreate_sRGBProfile();
  const flags = cmsFLAGS_BLACKPOINTCOMPENSATION;
  const toCmyk = l.cmsCreateTransform(srgb, TYPE_RGB_8, prof, TYPE_CMYK_8, INTENT_RELATIVE_COLORIMETRIC, flags);
  const toRgb = l.cmsCreateTransform(prof, TYPE_CMYK_8, srgb, TYPE_RGB_8, INTENT_RELATIVE_COLORIMETRIC, flags);
  if (!toCmyk || !toRgb) { l.cmsCloseProfile(prof); l.cmsCloseProfile(srgb); throw new Error("El perfil no sirve para convertir desde sRGB."); }
  dispose(); lcms = l; xf = { toCmyk, toRgb, profile: prof, srgb };
  return l.cmsGetProfileInfoASCII(prof, cmsInfoDescription, "en", "US") || "Perfil CMYK";
}

const DB = "estudio-icc", KEY = "cmyk";
const idb = (): Promise<IDBDatabase> => new Promise((res, rej) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore("p");
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
async function persist(p: IccProfile | null) {
  try {
    const db = await idb(); const tx = db.transaction("p", "readwrite");
    if (p) tx.objectStore("p").put({ name: p.name, bytes: p.bytes }, KEY); else tx.objectStore("p").delete(KEY);
  } catch { /* sin almacenamiento: el perfil vale solo en esta sesión */ }
}

export const useIcc = create<IccState>((set) => ({
  profile: null, ready: false,
  async loadFile(file) {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const l = await ensureLcms();
      const name = build(l, bytes);
      const profile = { name, bytes };
      set({ profile, ready: true }); void persist(profile);
      useApp.getState().toast(`Perfil CMYK cargado: ${name}`);
      return true;
    } catch (e) { useApp.getState().toast((e as Error).message || "No se pudo cargar el perfil.", "error"); return false; }
  },
  clear() { dispose(); set({ profile: null, ready: false }); void persist(null); },
}));

/** Recupera el perfil guardado en este equipo (si hay) al arrancar. */
export async function restoreIcc() {
  try {
    const db = await idb();
    const saved = await new Promise<IccProfile | undefined>((res) => { const r = db.transaction("p").objectStore("p").get(KEY); r.onsuccess = () => res(r.result); r.onerror = () => res(undefined); });
    if (!saved) return;
    const l = await ensureLcms();
    const name = build(l, saved.bytes);
    useIcc.setState({ profile: { name, bytes: saved.bytes }, ready: true });
  } catch { /* perfil dañado: se ignora */ }
}

const CHUNK = 1 << 20;
function run(t: number, input: Uint8Array, inCh: number, outCh: number): Uint8Array {
  const l = lcms!; const n = input.length / inCh; const out = new Uint8Array(n * outCh);
  for (let i = 0; i < n; i += CHUNK) {
    const m = Math.min(CHUNK, n - i);
    out.set(l.cmsDoTransform(t, input.subarray(i * inCh, (i + m) * inCh), m), i * outCh);
  }
  return out;
}

/** ¿Hay perfil ICC listo para convertir? */
export const iccReady = () => !!xf && !!lcms;

/** RGBA → CMYK de 8 bits por canal con el perfil cargado (la transparencia se aplana sobre blanco). */
export function iccRgbaToCmyk(rgba: Uint8ClampedArray | Uint8Array): Uint8Array {
  const n = rgba.length / 4; const rgb = new Uint8Array(n * 3);
  for (let i = 0, j = 0, k = 0; i < n; i++, j += 4, k += 3) {
    const a = rgba[j + 3] / 255;
    rgb[k] = Math.round(rgba[j] * a + 255 * (1 - a)); rgb[k + 1] = Math.round(rgba[j + 1] * a + 255 * (1 - a)); rgb[k + 2] = Math.round(rgba[j + 2] * a + 255 * (1 - a));
  }
  return run(xf!.toCmyk, rgb, 3, 4);
}

/** Prueba de color en su sitio: sRGB → perfil CMYK → sRGB (lo que se vería impreso). Respeta la transparencia. */
export function iccProofRgba(rgba: Uint8ClampedArray) {
  const n = rgba.length / 4; const rgb = new Uint8Array(n * 3);
  for (let i = 0, j = 0, k = 0; i < n; i++, j += 4, k += 3) { rgb[k] = rgba[j]; rgb[k + 1] = rgba[j + 1]; rgb[k + 2] = rgba[j + 2]; }
  const back = run(xf!.toRgb, run(xf!.toCmyk, rgb, 3, 4), 4, 3);
  for (let i = 0, j = 0, k = 0; i < n; i++, j += 4, k += 3) { if (rgba[j + 3] === 0) continue; rgba[j] = back[k]; rgba[j + 1] = back[k + 1]; rgba[j + 2] = back[k + 2]; }
}

/** Un píxel: CMYK en 0..1 con el perfil. */
export function iccPixelCmyk(r: number, g: number, b: number): { c: number; m: number; y: number; k: number } {
  const o = run(xf!.toCmyk, new Uint8Array([r, g, b]), 3, 4);
  return { c: o[0] / 255, m: o[1] / 255, y: o[2] / 255, k: o[3] / 255 };
}

/** Abre el selector de archivos y carga el perfil elegido. */
export async function loadIccFromPicker() {
  const f = (await pickFiles(".icc,.icm,application/vnd.iccprofile"))[0];
  if (f) await useIcc.getState().loadFile(f);
}
