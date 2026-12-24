import { describe, expect, it } from "vitest";
import { estimateWords, pitchShift, splitSentences } from "./audio";
import { phonemize } from "./g2p";
import { cardinal } from "./numbers";
import { tokenize } from "./normalize";
import { encodeText, exposeDurations, wordTimes, type PiperConfig } from "./piper";
import { layoutLines, splitPauses, voiceCacheKey } from "./script";

const ipa = (s: string) => phonemize(s.split(" ")).map((p) => p.join("")).join(" ");
const said = (s: string) => tokenize(s).flatMap((t) => t.say).join(" ");

describe("español de México", () => {
  it("pronuncia nombres mexicanos", () => {
    expect(ipa("México")).toBe("mˈɛxiko");
    expect(ipa("Oaxaca")).toBe("waxˈaka");
    expect(ipa("Xochimilco")).toBe("sˌotʃimˈilko");
    expect(ipa("Ximena")).toBe("ximˈena");
    expect(ipa("Tlaxcala")).toBe("tlakskˈala");
    expect(ipa("Coyoacán")).toBe("kˌoʝoakˈan");
  });
  it("sesea, yeísmo, erres y oclusivas suaves", () => {
    expect(ipa("cielo zapato llave")).toBe("sjˈelo sapˈato ʝˈaβe");
    expect(ipa("caro carro rosa honra")).toBe("kˈaɾo kˈaro rˈosa ˈonra");
    expect(ipa("los dedos")).toBe("los ðˈeðos");
    expect(ipa("un barco")).toBe("ˈum bˈaɾko");
    expect(ipa("gente guitarra pingüino huevo hielo")).toBe("xˈente ɣitˈara piŋɡwˈino wˈeβo jˈelo");
  });
  it("acentúa y forma diptongos", () => {
    expect(ipa("país día ciudad bueno")).toBe("paˈis ðˈia sjuðˈað βwˈeno");
    expect(ipa("atención")).toBe("ˌatensjˈon");
  });
});

describe("lectura de números y abreviaturas", () => {
  it("cantidades", () => {
    expect(cardinal(21, "m")).toBe("veintiún");
    expect(cardinal(1_000_100)).toBe("un millón cien");
    expect(cardinal(200, "f")).toBe("doscientas");
    expect(said("$68 y $1,500.50")).toBe("sesenta y ocho pesos y mil quinientos pesos con cincuenta centavos");
    expect(said("15% 2x1 7:30 3.5")).toBe("quince por ciento dos por uno siete treinta tres punto cinco");
    expect(said("1 peso, 21 horas, 1 de mayo, 3er lugar")).toBe("un peso veintiuna horas uno de mayo tercer lugar");
  });
  it("siglas, abreviaturas y adornos", () => {
    expect(said("Dr. López, CDMX 🎉 #Oferta")).toBe("doctor lópez ce de eme equis oferta");
    expect(tokenize("¿Listo? ¡Va!").map((t) => [t.text, t.punct])).toEqual([["¿Listo?", "?"], ["¡Va!", "!"]]);
  });
});

const cfg: PiperConfig = {
  audio: { sample_rate: 22050 }, inference: { noise_scale: 0.6, length_scale: 1, noise_w: 0.8 }, vowel_clusters: [["e", "ɪ"]],
  phoneme_id_map: Object.fromEntries(["_", "^", "$", " ", ".", "?", "ˈ", "eɪ", "e", "ɪ", "r", "s", "i", "o", "n"].map((s, i) => [s, [i]])),
};

describe("entrada y tiempos del modelo", () => {
  it("intercala relleno, une vocales y sigue cada palabra escrita", () => {
    const inp = encodeText("seis no", cfg);
    const id = (s: string) => cfg.phoneme_id_map[s][0];
    expect(inp.ids.filter((v, i) => i % 2 === 0 && v !== 0)).toEqual(["^", "s", "ˈ", "eɪ", "s", " ", "n", "ˈ", "o", ".", "$"].map(id));
    const times = wordTimes(inp, inp.ids.map(() => 1), cfg);
    expect(times.map((w) => w.text)).toEqual(["seis", "no"]);
    expect(times[0].end).toBeLessThan(times[1].start);
  });
  it("declara la salida de duraciones sin tocar el modelo", () => {
    const model = Uint8Array.from([8, 7]);
    const out = exposeDurations(model, "w_ceil");
    expect([...out.slice(0, 2)]).toEqual([8, 7]);
    expect(out[2]).toBe(0x3a); // ModelProto.graph
    expect(new TextDecoder().decode(out)).toContain("w_ceil");
  });
});

describe("guion", () => {
  it("parte por pausas", () => {
    expect(splitPauses("Hola [pausa] a todos [pausa 1,5s] [pausa 1] adiós")).toEqual([
      { text: "Hola", pauseAfter: 0.5 }, { text: "a todos", pauseAfter: 2.5 }, { text: "adiós", pauseAfter: 0 },
    ]);
  });
  it("solo regenera lo que cambia el audio", () => {
    const line = { text: "Hola a todos", voice: "es_MX-ald-medium", speed: 1, pitch: 0 };
    expect(voiceCacheKey({ ...line, text: " Hola  a todos " }, "piper")).toBe(voiceCacheKey(line, "piper"));
    expect(voiceCacheKey({ ...line, speed: 1.1 }, "piper")).not.toBe(voiceCacheKey(line, "piper"));
    expect(layoutLines([{ duration: 1, pauseAfter: 0.5 }, { duration: 2, pauseAfter: 0 }])).toEqual([{ start: 0, duration: 1 }, { start: 1.5, duration: 2 }]);
  });
});

describe("tono", () => {
  const rate = 16000;
  const sine = Float32Array.from({ length: rate }, (_, i) => 0.5 * Math.sin((2 * Math.PI * 200 * i) / rate));
  /** Frecuencia por cruces por cero ascendentes, sin los bordes. */
  const hz = (s: Float32Array) => { let n = 0; for (let i = 1600; i < s.length - 1600; i++) if (s[i - 1] < 0 && s[i] >= 0) n++; return n / ((s.length - 3200) / rate); };
  it("sube o baja el tono sin cambiar la duración", () => {
    for (const st of [-3, 2, 3]) {
      const out = pitchShift(sine, rate, st);
      expect(out.length).toBe(sine.length);
      expect(Math.abs(hz(out) / (200 * 2 ** (st / 12)) - 1)).toBeLessThan(0.03);
      expect(Math.max(...out)).toBeLessThan(0.6);
    }
  });
  it("sin cambio devuelve el mismo audio", () => expect(pitchShift(sine, rate, 0)).toBe(sine));
});

describe("ayudas del motor", () => {
  it("reparte las palabras sobre el tramo con sonido", () => {
    const x = new Float32Array(3000); x.fill(0.5, 500, 2500);
    const w = estimateWords("Hola, qué tal.", x, 1000);
    expect(w.map((v) => v.text)).toEqual(["Hola,", "qué", "tal."]);
    expect(w[0].start).toBeCloseTo(0.5);
    expect(w[2].end).toBeCloseTo(2.5);
    expect(w[1].start).toBeGreaterThan(w[0].end);
  });
  it("no parte frases cortas y sí las muy largas sin perder palabras", () => {
    expect(splitSentences("Hola. ¿Qué tal?")).toEqual(["Hola. ¿Qué tal?"]);
    const long = "uno dos tres cuatro cinco. ".repeat(20) + "palabra ".repeat(60);
    const parts = splitSentences(long, 100);
    expect(parts.every((p) => p.length <= 101)).toBe(true);
    expect(parts.join(" ").split(/\s+/)).toEqual(long.trim().split(/\s+/));
  });
});
