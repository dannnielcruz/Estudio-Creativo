/** Importa preajustes .xmp de Lightroom como preajustes propios y dice qué no se pudo traducir. */
import { parseLightroomXmp } from "@estudio/document";
import { create } from "zustand";
import { useDevelop } from "./developStore";
import { useApp } from "./store";
import { pickFiles } from "./platform";

export interface XmpReport { file: string; name?: string; error?: string; skipped: string[]; approximate: string[] }
export const useXmpReport = create<{ report: XmpReport[] | null }>(() => ({ report: null }));

export async function importXmpFiles(files: File[]): Promise<XmpReport[]> {
  const report: XmpReport[] = []; const presets = [];
  for (const f of files) {
    try {
      if (f.size > 2_000_000) throw new Error("El archivo es demasiado grande para ser un preajuste");
      const r = parseLightroomXmp(await f.text(), f.name.replace(/\.xmp$/i, ""));
      presets.push(r.preset);
      report.push({ file: f.name, name: r.preset.name, skipped: r.skipped, approximate: r.approximate });
    } catch (e) {
      report.push({ file: f.name, error: e instanceof Error ? e.message : String(e), skipped: [], approximate: [] });
    }
  }
  if (presets.length) useDevelop.getState().addPresets(presets);
  return report;
}

export async function importLightroomPresets(): Promise<void> {
  // en Android el selector no conoce la extensión .xmp: se deja elegir cualquier archivo
  const files = await pickFiles(/Android/i.test(navigator.userAgent) ? "*/*" : ".xmp", true);
  if (!files.length) return;
  const report = await importXmpFiles(files);
  useXmpReport.setState({ report });
  const ok = report.filter((r) => !r.error).length;
  useApp.getState().toast(ok ? `${ok} preajuste${ok === 1 ? "" : "s"} de Lightroom importado${ok === 1 ? "" : "s"}` : "No se pudo importar ningún preajuste");
}
