/** Números a palabras como se dicen en México. */
const UNITS = ["cero", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez", "once", "doce", "trece", "catorce", "quince", "dieciséis", "diecisiete", "dieciocho", "diecinueve", "veinte", "veintiuno", "veintidós", "veintitrés", "veinticuatro", "veinticinco", "veintiséis", "veintisiete", "veintiocho", "veintinueve"];
const TENS = ["", "", "", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
const HUNDREDS = ["", "ciento", "doscientos", "trescientos", "cuatrocientos", "quinientos", "seiscientos", "setecientos", "ochocientos", "novecientos"];

export type Agreement = "none" | "m" | "f";

/** «uno» se acorta o concuerda cuando le sigue un sustantivo: un peso, veintiuna horas. */
const agree = (words: string, a: Agreement) =>
  a === "none" ? words
    : a === "f" ? words.replace(/uno$/, "una").replace(/veintiún$/, "veintiuna").replace(/ientos\b/g, "ientas")
      : words.replace(/veintiuno$/, "veintiún").replace(/uno$/, "un");

function below1000(n: number): string {
  if (n === 100) return "cien";
  const h = Math.floor(n / 100), r = n % 100;
  const rest = r === 0 ? "" : r < 30 ? UNITS[r] : TENS[Math.floor(r / 10)] + (r % 10 ? ` y ${UNITS[r % 10]}` : "");
  return [HUNDREDS[h], rest].filter(Boolean).join(" ");
}

export function cardinal(n: number, a: Agreement = "none"): string {
  if (n === 0) return "cero";
  const out: string[] = [];
  const millions = Math.floor(n / 1e6), thousands = Math.floor((n % 1e6) / 1000), rest = n % 1000;
  if (millions) out.push(millions === 1 ? "un millón" : `${cardinal(millions, "m")} millones`);
  if (thousands) out.push(thousands === 1 ? "mil" : `${agree(below1000(thousands), a === "f" ? "f" : "m")} mil`);
  if (rest) out.push(agree(below1000(rest), a));
  return out.join(" ");
}

export const digits = (s: string) => [...s].map((d) => UNITS[Number(d)]).join(" ");

const ORDINALS = ["", "primer", "segund", "tercer", "cuart", "quint", "sext", "séptim", "octav", "noven", "décim"];
export function ordinal(n: number, suffix: string): string {
  if (n < 1 || n > 10) return cardinal(n);
  const s = suffix.toLowerCase();
  if ((n === 1 || n === 3) && (s === "er" || s === ".er")) return ORDINALS[n];
  const fem = s === "a" || s === "ª" || s === "ra" || s === "da" || s === "ta" || s === "ma" || s === "va" || s === "na";
  return ORDINALS[n] + (fem ? "a" : "o");
}
