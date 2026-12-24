/** Escribe con letras lo que el modelo de voz lee mal (precios, horas, porcentajes, cifras), como se dice en
 *  México. Solo cambia lo que se le manda al modelo: el guion y los subtítulos quedan como se escribieron. */

const UNITS = ["cero", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez", "once",
  "doce", "trece", "catorce", "quince", "dieciséis", "diecisiete", "dieciocho", "diecinueve", "veinte", "veintiuno",
  "veintidós", "veintitrés", "veinticuatro", "veinticinco", "veintiséis", "veintisiete", "veintiocho", "veintinueve"];
const TENS = ["", "", "", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
const HUNDREDS = ["", "ciento", "doscientos", "trescientos", "cuatrocientos", "quinientos", "seiscientos",
  "setecientos", "ochocientos", "novecientos"];

export function numberWords(n: number): string {
  if (n < 30) return UNITS[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? ` y ${UNITS[n % 10]}` : "");
  if (n === 100) return "cien";
  if (n < 1000) return HUNDREDS[Math.floor(n / 100)] + (n % 100 ? ` ${numberWords(n % 100)}` : "");
  const [size, one, many] = n < 1e6 ? [1e3, "mil", "mil"] : [1e6, "un millón", "millones"];
  const times = Math.floor(n / size), rest = n % size;
  const head = times === 1 ? one : `${short(numberWords(times))} ${many}`;
  return head + (rest ? ` ${numberWords(rest)}` : "");
}

/** «uno» se acorta delante de un nombre: un peso, veintiún pesos. */
const short = (words: string) => words.replace(/veintiuno$/, "veintiún").replace(/uno$/, "un");

const NUM = String.raw`\d{1,3}(?:,\d{3})+|\d+`;
const value = (s: string) => Number(s.replace(/,/g, ""));
const plain = (s: string) => (value(s) < 1e9 && !/^0\d/.test(s) ? numberWords(value(s)) : [...s].map((d) => UNITS[+d] ?? "").join(" "));

function clock(h: number, m: number): string {
  const hour = h % 12 || 12;
  const when = h === 0 || h >= 19 ? "de la noche" : h < 12 ? "de la mañana" : h === 12 ? "del día" : "de la tarde";
  const minutes = m === 0 ? "" : m === 15 ? " y cuarto" : m === 30 ? " y media" : ` ${numberWords(m)}`;
  return `${hour === 1 ? "una" : numberWords(hour)}${minutes} ${when}`;
}

export function spokenText(text: string): string {
  return text
    .replace(new RegExp(String.raw`\$\s?(${NUM})(?:\.(\d{2}))?`, "g"), (_, whole: string, cents?: string) => {
      const n = value(whole);
      const money = `${short(plain(whole))} ${n === 1 ? "peso" : "pesos"}`;
      return cents && +cents ? `${money} con ${short(numberWords(+cents))} centavos` : money;
    })
    .replace(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g, (_, h: string, m: string) => clock(+h, +m))
    .replace(/\b(\d+)\s?[x×]\s?(\d+)\b/g, (_, a: string, b: string) => `${plain(a)} por ${plain(b)}`)
    .replace(new RegExp(String.raw`(${NUM})(?:\.(\d+))?\s?%`, "g"), (_, a: string, d?: string) =>
      `${plain(a)}${d ? ` punto ${plain(d)}` : ""} por ciento`)
    .replace(new RegExp(String.raw`(?<![\p{L}\d])(${NUM})(?:\.(\d+))?(?![\p{L}\d])`, "gu"), (_, a: string, d?: string) =>
      `${plain(a)}${d ? ` punto ${plain(d)}` : ""}`)
    .replace(/\bCDMX\b/g, "Ciudad de México");
}
