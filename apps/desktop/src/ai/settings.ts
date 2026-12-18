import { DEFAULT_PROVIDER, getProvider } from "./providers";
import type { Quality } from "./types";

/** Ajustes NO secretos (proveedor, modelo, calidad). Las llaves nunca pasan por aquí. */
export interface AiSettings { provider: string; models: Record<string, string>; quality: Quality }

const KEY = "estudio.ai.v1";

export function loadSettings(): AiSettings {
  try {
    const j = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return {
      provider: getProvider(j.provider ?? DEFAULT_PROVIDER).id,
      models: typeof j.models === "object" && j.models ? Object.fromEntries(Object.entries(j.models).filter(([, v]) => typeof v === "string" && /^[\w.\-:]{1,64}$/.test(v as string))) as Record<string, string> : {},
      quality: ["auto", "low", "medium", "high"].includes(j.quality) ? j.quality : "auto",
    };
  } catch { return { provider: DEFAULT_PROVIDER, models: {}, quality: "auto" }; }
}

export function saveSettings(s: AiSettings) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* sin almacenamiento */ } }

export const modelFor = (s: AiSettings, provider: string) => s.models[provider] || getProvider(provider).defaultModel;
