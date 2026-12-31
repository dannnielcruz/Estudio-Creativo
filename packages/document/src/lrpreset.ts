/**
 * Preajustes de Lightroom / Camera Raw (.xmp): traduce lo que tiene equivalente en Revelado y dice qué no.
 * Los motores no son iguales: el resultado se parece, no es idéntico.
 */
import { defaultAdjustments, HSL_BANDS, normalizeAdjustments, type DevelopPreset } from "./develop";
import type { Adjustments, CurvePoint } from "./types";
import { uid } from "./ids";

export interface LightroomImport { preset: DevelopPreset; skipped: string[]; approximate: string[] }

const unescape = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, "&");

export function parseLightroomXmp(text: string, fallbackName = "Preajuste de Lightroom"): LightroomImport {
  if (!/camera-raw-settings/.test(text)) throw new Error("No es un preajuste de Lightroom (.xmp)");
  const xml = text.replace(/<!--[\s\S]*?-->/g, "");
  // los ajustes viven como atributos o como elementos crs:*; los de un <crs:Look> o de máscaras no son del preajuste
  const flat = xml.replace(/<crs:(Look|MaskGroupBasedCorrections|PaintBasedCorrections|GradientBasedCorrections|CircularGradientBasedCorrections|RetouchInfo|RetouchAreas)\b[\s\S]*?<\/crs:\1>/g, "");
  const values = new Map<string, string>();
  for (const m of flat.matchAll(/\bcrs:([A-Za-z0-9_]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) values.set(m[1], unescape(m[3] ?? m[4] ?? ""));
  for (const m of flat.matchAll(/<crs:([A-Za-z0-9_]+)(?:\s[^>]*)?>([^<]*)<\/crs:\1>/g)) if (m[2].trim()) values.set(m[1], unescape(m[2].trim()));
  const block = (tag: string) => flat.match(new RegExp(`<crs:${tag}\\b[^>]*>([\\s\\S]*?)</crs:${tag}>`))?.[1];
  const items = (tag: string) => [...(block(tag)?.matchAll(/<rdf:li\b[^>]*>([^<]*)<\/rdf:li>/g) ?? [])].map((m) => unescape(m[1].trim()));

  const used = new Set<string>();
  const num = (k: string): number | undefined => { const v = values.get(k); if (v === undefined) return undefined; used.add(k); const n = Number(v); return Number.isFinite(n) ? n : undefined; };
  const out = defaultAdjustments(); const keys = new Set<keyof Adjustments>(); const approximate: string[] = []; const skipped: string[] = [];
  const put = <K extends keyof Adjustments>(k: K, v: Adjustments[K]) => { out[k] = v; keys.add(k); };
  type Num = Exclude<{ [K in keyof Adjustments]: Adjustments[K] extends number ? K : never }[keyof Adjustments], undefined>;
  const map = (from: string | string[], to: Num, f: (n: number) => number = (n) => n) => {
    for (const k of ([] as string[]).concat(from)) { const n = num(k); if (n !== undefined) { put(to, f(n)); return; } }
  };

  map(["Exposure2012", "Exposure"], "exposure");
  map(["Contrast2012", "Contrast"], "contrast");
  map("Highlights2012", "highlights");
  map("Shadows2012", "shadows");
  map("Whites2012", "whites");
  map("Blacks2012", "blacks");
  map("Texture", "texture"); map("Clarity2012", "clarity"); map("Dehaze", "dehaze");
  map("Vibrance", "vibrance"); map("Saturation", "saturation");
  map("Sharpness", "sharpen", (n) => (n * 2) / 3);
  map("LuminanceSmoothing", "denoise");
  map("GrainAmount", "grain");
  map("PostCropVignetteAmount", "vignette");
  map("VignetteAmount", "lensVignette", (n) => Math.max(0, n));

  // Balance de blancos: en JPEG viene como incremento; en RAW, en kelvin (se aproxima desde 5500 K).
  map("IncrementalTemperature", "temperature"); map("IncrementalTint", "tint");
  const kelvin = num("Temperature"), tint = num("Tint");
  if (!keys.has("temperature") && kelvin !== undefined && kelvin > 0) { put("temperature", Math.round(Math.log2(kelvin / 5500) * 100)); approximate.push("Temperatura en kelvin"); }
  if (!keys.has("tint") && tint !== undefined) { put("tint", Math.round(tint / 1.5)); approximate.push("Matiz de balance de blancos"); }

  // Curvas de tono (0..255)
  const curve = (tag: string): CurvePoint[] | undefined => {
    const pts = items(tag).map((s) => s.split(",").map(Number)).filter((p) => p.length === 2 && p.every(Number.isFinite)).map(([x, y]) => ({ x: x / 255, y: y / 255 }));
    return pts.length >= 2 ? pts : undefined;
  };
  const curves = { rgb: curve("ToneCurvePV2012") ?? curve("ToneCurve"), r: curve("ToneCurvePV2012Red") ?? curve("ToneCurveRed"), g: curve("ToneCurvePV2012Green") ?? curve("ToneCurveGreen"), b: curve("ToneCurvePV2012Blue") ?? curve("ToneCurveBlue") };
  if (Object.values(curves).some(Boolean)) put("curves", { rgb: curves.rgb ?? out.curves.rgb, r: curves.r ?? out.curves.r, g: curves.g ?? out.curves.g, b: curves.b ?? out.curves.b });

  // Mezclador de color
  const hsl = out.hsl.map((b) => ({ ...b })); let anyHsl = false;
  HSL_BANDS.forEach((band, i) => {
    const name = band.id[0].toUpperCase() + band.id.slice(1);
    for (const [prefix, key] of [["HueAdjustment", "h"], ["SaturationAdjustment", "s"], ["LuminanceAdjustment", "l"]] as const) {
      const n = num(prefix + name); if (n !== undefined) { hsl[i][key] = n; anyHsl = true; }
    }
  });
  if (anyHsl) put("hsl", hsl);

  // Gradación de color (sombras y luces)
  map("SplitToningShadowHue", "toneShadowHue"); map("SplitToningShadowSaturation", "toneShadowSat");
  map("SplitToningHighlightHue", "toneHighHue"); map("SplitToningHighlightSaturation", "toneHighSat");

  if (values.get("ConvertToGrayscale") === "True") {
    used.add("ConvertToGrayscale"); put("saturation", -100); put("vibrance", 0);
    if ([...values.keys()].some((k) => k.startsWith("GrayMixer") && Number(values.get(k)))) skipped.push("Mezcla de blanco y negro por color");
  }

  // Lo que no tiene equivalente: solo se avisa si de verdad cambiaba algo.
  const nonZero = (...ks: string[]) => ks.some((k) => Number(values.get(k) ?? 0) !== 0);
  const note = (cond: boolean, label: string) => { if (cond) skipped.push(label); };
  note(nonZero("ParametricShadows", "ParametricDarks", "ParametricLights", "ParametricHighlights"), "Curva paramétrica");
  note(nonZero("ColorGradeMidtoneSat", "ColorGradeMidtoneLum"), "Gradación de color de medios tonos");
  note(nonZero("ColorGradeGlobalSat", "ColorGradeGlobalLum"), "Gradación de color global");
  note(nonZero("ColorGradeShadowLum", "ColorGradeHighlightLum"), "Luminancia de la gradación de color");
  note(nonZero("SplitToningBalance"), "Equilibrio de la gradación de color");
  note(nonZero("ShadowTint", "RedHue", "RedSaturation", "GreenHue", "GreenSaturation", "BlueHue", "BlueSaturation"), "Calibración de cámara");
  note(values.has("ColorNoiseReduction") && ![0, 25].includes(Number(values.get("ColorNoiseReduction"))), "Reducción de ruido de color");
  note(nonZero("LensProfileEnable"), "Perfil de lente");
  note(nonZero("LensManualDistortionAmount"), "Distorsión de lente manual");
  note(nonZero("DefringePurpleAmount", "DefringeGreenAmount", "AutoLateralCA"), "Aberración cromática y halos");
  note(nonZero("PerspectiveUpright", "PerspectiveVertical", "PerspectiveHorizontal", "PerspectiveRotate"), "Perspectiva");
  note(values.get("HasCrop") === "True", "Recorte");
  note(/<crs:Look\b[\s\S]*?crs:Name/.test(xml), "Perfil creativo (Look)");
  const profile = values.get("CameraProfile");
  note(!!profile && !/^(Adobe Standard|Adobe Color|Embedded)$/i.test(profile), `Perfil de cámara «${profile}»`);
  note(/<crs:(MaskGroupBasedCorrections|PaintBasedCorrections|GradientBasedCorrections|CircularGradientBasedCorrections)\b/.test(xml), "Máscaras y correcciones locales");

  if (!keys.size) throw new Error("El preajuste no tiene ajustes que se puedan aplicar aquí");
  const name = (items("Name")[0] || values.get("Name") || fallbackName).slice(0, 80);
  return { preset: { id: uid("preset"), name, adjustments: normalizeAdjustments(out), keys: [...keys] }, skipped, approximate };
}
