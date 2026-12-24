import { cardinal, digits, ordinal, type Agreement } from "./numbers";

/**
 * Texto del guion → palabras que se van a decir. Cada `Token` conserva lo que se escribió
 * (`text`, para los subtítulos) junto con cómo se lee (`say`).
 */
export interface Token { text: string; say: string[]; punct: string }

const ABBR: Record<string, string> = {
  "dr.": "doctor", "dra.": "doctora", "sr.": "señor", "sra.": "señora", "srta.": "señorita", "lic.": "licenciado",
  "ing.": "ingeniero", "av.": "avenida", "col.": "colonia", "núm.": "número", "no.": "número", "etc.": "etcétera", "ud.": "usted", "uds.": "ustedes",
};
const UNIT: Record<string, [string, string]> = {
  km: ["kilómetro", "kilómetros"], kg: ["kilo", "kilos"], cm: ["centímetro", "centímetros"], gb: ["giga", "gigas"],
  mb: ["mega", "megas"], min: ["minuto", "minutos"], seg: ["segundo", "segundos"], hrs: ["hora", "horas"], mxn: ["peso", "pesos"],
};
const LETTERS: Record<string, string> = {
  a: "a", b: "be", c: "ce", d: "de", e: "e", f: "efe", g: "ge", h: "hache", i: "i", j: "jota", k: "ka", l: "ele", m: "eme", n: "ene",
  ñ: "eñe", o: "o", p: "pe", q: "cu", r: "erre", s: "ese", t: "te", u: "u", v: "uve", w: "doble u", x: "equis", y: "ye", z: "zeta",
};

/** Palabras que siguen a un número y no son el sustantivo que cuenta («1 de mayo»). */
const NOT_NOUN = new Set(["de", "a", "en", "y", "o", "al", "del", "por", "para", "con", "es", "son", "que"]);
const FEM = /(a|as|ción|ciones|dad|dades)$/;

function agreementFor(next: string): Agreement {
  const w = next.toLowerCase().replace(/[^\p{L}]/gu, "");
  if (!w || NOT_NOUN.has(w)) return "none";
  if (/^(día|días|mapa|mapas)$/.test(w)) return "m";
  return FEM.test(w) ? "f" : "m";
}

const int = (s: string) => Number(s.replace(/[,\s]/g, ""));
const NUM = String.raw`\d{1,3}(?:,\d{3})+|\d+`;

function number(s: string, a: Agreement): string {
  const [whole, dec] = s.split(".");
  // Cantidades larguísimas o con cero a la izquierda se leen cifra por cifra.
  if ((whole.length > 1 && whole.startsWith("0")) || int(whole) >= 1e12) return digits(whole.replace(/\D/g, ""));
  if (dec === undefined) return cardinal(int(whole), a);
  const tail = dec.startsWith("0") || dec.length > 2 ? digits(dec) : cardinal(Number(dec));
  return `${cardinal(int(whole))} punto ${tail}`;
}

function money(s: string): string {
  const [whole, dec] = s.split(".");
  const n = int(whole);
  const main = `${cardinal(n, "m")}${n >= 1e6 && n % 1e6 === 0 ? " de" : ""} ${n === 1 ? "peso" : "pesos"}`;
  const c = dec ? Number(dec.padEnd(2, "0").slice(0, 2)) : 0;
  return c ? `${main} con ${cardinal(c, "m")} ${c === 1 ? "centavo" : "centavos"}` : main;
}

function sayWord(core: string, next: string): string {
  const low = core.toLowerCase();
  let m: RegExpMatchArray | null;
  if (ABBR[low]) return ABBR[low];
  if ((m = low.match(new RegExp(`^\\$((?:${NUM})(?:\\.\\d+)?)$`)))) return money(m[1]);
  if ((m = low.match(new RegExp(`^((?:${NUM})(?:\\.\\d+)?)%$`)))) return `${number(m[1], "none")} por ciento`;
  if ((m = low.match(/^(\d{1,2}):(\d{2})$/))) {
    const h = cardinal(Number(m[1]), "f"), min = Number(m[2]);
    return min ? `${h} ${min < 10 ? "cero " : ""}${cardinal(min)}` : `${h} en punto`;
  }
  if ((m = low.match(/^(\d+)x(\d+)$/))) return `${cardinal(Number(m[1]))} por ${cardinal(Number(m[2]))}`;
  if ((m = low.match(/^(\d+)\.?(º|°|ª|er|ro|do|to|mo|vo|no|ra|da|ta|ma|va|na)$/))) return ordinal(Number(m[1]), m[2]);
  if ((m = low.match(new RegExp(`^((?:${NUM})(?:\\.\\d+)?)([a-z]*)$`)))) {
    const [, n, unit] = m;
    if (!unit) return number(n, n.includes(".") ? "none" : agreementFor(next));
    const u = UNIT[unit];
    if (u) return `${number(n, unit === "hrs" ? "f" : "m")} ${u[int(n) === 1 ? 0 : 1]}`;
    return `${number(n, "none")} ${unit}`;
  }
  // Siglas sin vocales o muy cortas: se deletrean (CDMX, TV, SMS).
  if (/^\p{Lu}{2,5}$/u.test(core) && (!/[AEIOUÁÉÍÓÚ]/.test(core) || core.length === 2)) return [...low].map((l) => LETTERS[l] ?? l).join(" ");
  if (/\d/.test(low)) return low.replace(/\d+/g, (d) => ` ${cardinal(Number(d))} `);
  return low;
}

export function tokenize(input: string): Token[] {
  const raw = input.replace(/\p{Extended_Pictographic}|\uFE0F|\u200D/gu, " ").replace(/[—–]/g, ", ").split(/\s+/).filter(Boolean);
  const out: Token[] = [];
  raw.forEach((piece, i) => {
    const lead = piece.match(/^[¿¡"«“'(\[#@]*/)![0];
    let core = piece.slice(lead.length);
    let tail = core.match(/[.,;:!?…"»”')\]]*$/)![0];
    core = core.slice(0, core.length - tail.length);
    if (tail.startsWith(".") && ABBR[`${core.toLowerCase()}.`]) { core += "."; tail = tail.slice(1); }
    const punct = tail.match(/[?!…]|\.\.\.|\.|;|:|,/)?.[0] ?? "";
    if (!core) {
      if (punct && out.length) out[out.length - 1].punct ||= punct;
      return;
    }
    const say = sayWord(core, raw[i + 1] ?? "")
      .split(/[^\p{L}]+/u).filter(Boolean);
    if (say.length) out.push({ text: lead.replace(/[#@(\[]/g, "") + core + tail, say, punct: punct === "..." ? "…" : punct });
  });
  return out;
}
