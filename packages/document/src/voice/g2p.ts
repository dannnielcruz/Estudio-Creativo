/**
 * Español de México → fonemas AFI, con el mismo inventario con el que se entrenaron las voces Piper es_MX.
 * Escrito aquí para no distribuir espeak-ng (GPL). Ver docs/voz.md.
 */

/** Se sube cada vez que cambian las reglas: invalida el audio en caché. */
export const G2P_VERSION = 1;

/** Palabras que se escriben de una forma y en México se dicen de otra. La respelling usa ortografía española. */
const RESPELL: Record<string, string> = {
  méxico: "méjico", mexicano: "mejicano", mexicana: "mejicana", mexicanos: "mejicanos", mexicanas: "mejicanas", mexicali: "mejicali",
  oaxaca: "uajaca", oaxaqueño: "uajaqueño", oaxaqueña: "uajaqueña", xalapa: "jalapa", ximena: "jimena", xavier: "javier",
  texas: "tejas", xochimilco: "sochimilco", xóchitl: "sóchil", xochitl: "sóchil", xola: "chola", uxmal: "ushmal", mixiote: "mishiote",
  // Voces inglesas de uso diario en redes.
  app: "ap", apps: "aps", reel: "ril", reels: "rils", tiktok: "tiktok", whatsapp: "guatsap", facebook: "feisbuk", iphone: "aifon",
  online: "onlain", link: "link", like: "laik", likes: "laiks", youtube: "yutub", google: "gugol", wifi: "guaifai", show: "shou",
  marketing: "márketin", latte: "late", email: "imeil", influencer: "ínfluenser", followers: "fólouers", story: "estori", stories: "estoris",
};

/** Palabras átonas: no llevan acento dentro de la frase. */
const UNSTRESSED = new Set("de la el en y a los se del las por con su para al lo pero sus le o que porque mi tu te me nos ni si sin sobre hasta donde quien cuando como desde entre muy es".split(" "));

const VOWELS = "aeiouáéíóúü";
const isVowel = (c: string | undefined) => !!c && VOWELS.includes(c);
const plain = (c: string) => ({ á: "a", é: "e", í: "i", ó: "o", ú: "u", ü: "u" } as Record<string, string>)[c] ?? c;

interface Seg { p: string; vowel?: boolean; accent?: boolean; weak?: boolean }

/** Letras → sonidos de una palabra, sin alófonos ni acento todavía. */
function segments(word: string): Seg[] {
  const out: Seg[] = [];
  const c = [...word];
  const push = (p: string) => out.push({ p });
  for (let i = 0; i < c.length; i++) {
    const ch = c[i], n = c[i + 1], n2 = c[i + 2];
    const front = n !== undefined && "eiéí".includes(n);
    if (isVowel(ch)) out.push({ p: plain(ch), vowel: true, accent: "áéíóú".includes(ch), weak: "iuü".includes(ch) });
    else if (ch === "b" || ch === "v") push("b");
    else if (ch === "c") { if (n === "h") { push("tʃ"); i++; } else push(front ? "s" : "k"); }
    else if (ch === "q") { push("k"); if (n === "u") i++; }
    else if (ch === "g") {
      if (front) push("x");
      else { push("ɡ"); if (n === "u" && n2 !== undefined && "eiéí".includes(n2)) i++; }
    }
    else if (ch === "h") {
      // «hue» y «hie» empiezan con semivocal; en cualquier otro caso la h es muda.
      if (n === "u" && isVowel(n2)) { push("w"); i++; } else if (n === "i" && isVowel(n2)) { push("j"); i++; }
    }
    else if (ch === "j") push("x");
    else if (ch === "l") { if (n === "l") { push("ʝ"); i++; } else push("l"); }
    else if (ch === "ñ") push("ɲ");
    else if (ch === "r") {
      if (n === "r") { push("r"); i++; }
      else push(i === 0 || "nls".includes(c[i - 1]) ? "r" : "ɾ");
    }
    else if (ch === "s") { if (n === "h") { push("ʃ"); i++; } else push("s"); }
    else if (ch === "x") { if (i === 0) push("s"); else { push("k"); push("s"); } }
    else if (ch === "y") {
      if (isVowel(n)) push("ʝ");
      else out.push({ p: "i", vowel: true, weak: true });
    }
    else if (ch === "z") push("s");
    else if (ch === "w") push("w");
    else if (ch === "p" && i === 0 && n === "s") continue;
    else push(ch);
  }
  return out;
}

/** Sílaba tónica según las reglas de acentuación; devuelve el índice del segmento que lleva el acento. */
function stressAt(segs: Seg[], word: string): number {
  // Núcleos: una vocal fuerte o un diptongo cuentan como una sola sílaba.
  const nuclei: number[][] = [];
  for (let i = 0; i < segs.length; i++) {
    if (!segs[i].vowel) continue;
    const last = nuclei[nuclei.length - 1];
    const prev = last && last[last.length - 1] === i - 1 ? segs[i - 1] : null;
    const diphthong = prev && ((prev.weak && !prev.accent) || (segs[i].weak && !segs[i].accent));
    if (diphthong) last.push(i); else nuclei.push([i]);
  }
  if (!nuclei.length) return -1;
  let k = nuclei.findIndex((nu) => nu.some((i) => segs[i].accent));
  if (k < 0) k = /[aeiouns]$/.test(word) && nuclei.length > 1 ? nuclei.length - 2 : nuclei.length - 1;
  const nu = nuclei[k];
  // En un diptongo el acento cae en la vocal fuerte; entre dos débiles, en la segunda.
  return nu.find((i) => segs[i].accent) ?? nu.find((i) => !segs[i].weak) ?? nu[nu.length - 1];
}

/** Semivocales: i/u junto a otra vocal. */
function glides(segs: Seg[], stress: number) {
  segs.forEach((s, i) => {
    if (!s.vowel || !s.weak || s.accent || i === stress) return;
    const prev = segs[i - 1], next = segs[i + 1];
    if (next?.vowel) { s.p = s.p === "i" ? "j" : "w"; s.vowel = false; }
    else if (prev?.vowel) { s.p = s.p === "i" ? "ɪ" : "ʊ"; s.vowel = false; }
  });
}

/**
 * Fonemas de una frase: un arreglo de símbolos por palabra. `breaks[i]` indica que después de la
 * palabra i hay puntuación, así que la siguiente empieza como al inicio de frase.
 */
export function phonemize(words: string[], breaks: boolean[] = []): string[][] {
  const all = words.map((w, wi) => {
    const low = w.toLowerCase().normalize("NFC");
    const spelled = RESPELL[low] ?? low;
    const segs = segments(spelled);
    const unstressed = UNSTRESSED.has(low) && !breaks[wi];
    const stress = unstressed ? -1 : stressAt(segs, spelled);
    glides(segs, stress < 0 ? stressAt(segs, spelled) : stress);
    return { segs, stress };
  });
  // Alófonos, mirando a través de las palabras como al hablar de corrido.
  let prev: string | null = null;
  return all.map(({ segs, stress }, wi) => {
    const vowelsBefore = segs.slice(0, Math.max(0, stress)).filter((s) => s.vowel).length;
    const secondary = vowelsBefore >= 2 ? segs.findIndex((s) => s.vowel) : -1;
    const out: string[] = [];
    segs.forEach((s, i) => {
      let p = s.p;
      const next: string | undefined = segs[i + 1]?.p ?? (breaks[wi] ? undefined : all[wi + 1]?.segs[0]?.p);
      const stop = prev === null || prev === "m" || prev === "n" || prev === "ɲ" || prev === "ŋ";
      if (p === "b" && !stop) p = "β";
      else if (p === "d" && !stop && prev !== "l") p = "ð";
      else if (p === "ɡ" && !stop) p = "ɣ";
      else if (p === "n" && (next === "b" || next === "p")) p = "m";
      else if (p === "n" && (next === "k" || next === "ɡ")) p = "ŋ";
      else if (p === "e" && next === "x" && i === stress) p = "ɛ";
      if (i === stress) out.push("ˈ"); else if (i === secondary) out.push("ˌ");
      out.push(...p);
      prev = p;
    });
    if (breaks[wi]) prev = null;
    return out;
  });
}
