// Los tipos de `hyphen` van aparte; la app también los necesita al compilar este paquete.
// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="./hyphen.d.ts" />
/** Corte de palabras con guion: patrones de TeX del paquete `hyphen`. */
import de from "hyphen/de-1996/index.js";
import en from "hyphen/en-us/index.js";
import es from "hyphen/es/index.js";
import fr from "hyphen/fr/index.js";
import it from "hyphen/it/index.js";
import pt from "hyphen/pt/index.js";

const SOFT = "\u00ad";
const BY_LANG: Record<string, { hyphenateSync(text: string): string }> = { es, en, pt, fr, de, it };

/** Posiciones (índices en `word`) donde la palabra puede cortarse, dejando al menos dos letras a cada lado. */
export function hyphenPoints(word: string, lang = "es"): number[] {
  const parts = (BY_LANG[lang] ?? es).hyphenateSync(word).split(SOFT);
  const out: number[] = [];
  let at = 0;
  for (const part of parts.slice(0, -1)) {
    at += part.length;
    if (at >= 2 && word.length - at >= 2) out.push(at);
  }
  return out;
}
