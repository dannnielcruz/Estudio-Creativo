import type { Speech } from "@estudio/document";

/**
 * Un motor de voz. Todavía no hay ninguno instalado: ninguna voz se empaqueta sin licencia clara y sin
 * que el acento esté aprobado (docs/voz.md). En desarrollo, las pruebas ponen uno falso en `window.__voiceEngine`.
 */
export interface VoiceEngine {
  id: string;
  generate(text: string, opts: { voice: string; speed: number; pitch: number; referenceMediaId?: string }): Promise<Speech>;
}

export const voiceEngine = (): VoiceEngine | null => (import.meta.env.DEV ? ((window as any).__voiceEngine ?? null) : null);
