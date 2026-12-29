/**
 * EPS: un intérprete del subconjunto de PostScript que usan los archivos de ilustración (prólogo con alias,
 * trazados, color, matrices, degradados y texto) y un escritor de EPS. Sin servicios ni programas externos.
 */
import { boundsOf, transformSubpaths, type Matrix, multiply } from "./path";
import { newPathLayer } from "./vector";
import { newTextLayer } from "./document";
import type { Anchor, Gradient, Layer, Paint, PathLayer, Subpath } from "./types";

/** 1 punto de PostScript = 4/3 px, igual que al exportar. */
const PX = 4 / 3;
const MAX_OPS = 4_000_000, MAX_STACK = 100_000, MAX_SHAPES = 20_000, MAX_DEPTH = 200;

export interface EpsImportResult { width: number; height: number; layers: Layer[]; skipped: string[] }

interface Name { n: string; lit: boolean }
interface Str { s: string }
interface Proc { proc: Obj[] }
type Dict = Map<string, Obj>;
type Obj = number | boolean | null | Name | Str | Proc | Obj[] | Dict | Mark | Op | File;
interface Mark { mark: true }
interface Op { op: () => void }
interface File { file: true }

const MARK: Mark = { mark: true }, FILE: File = { file: true };
const isName = (o: Obj): o is Name => !!o && typeof o === "object" && "n" in o;
const isStr = (o: Obj): o is Str => !!o && typeof o === "object" && "s" in o;
const isProc = (o: Obj): o is Proc => !!o && typeof o === "object" && "proc" in o;
const isMark = (o: Obj): boolean => o === MARK;
const keyOf = (o: Obj): string => (isName(o) ? o.n : isStr(o) ? o.s : String(o));

class Stop { constructor(readonly kind: "exit" | "stop" | "quit") {} }

// ---------- Lector de fichas ----------

const WS = new Set([" ", "\t", "\r", "\n", "\f", "\0"]);
const DELIM = new Set(["(", ")", "<", ">", "[", "]", "{", "}", "/", "%"]);

class Scanner {
  i = 0;
  constructor(readonly src: string) {}
  /** Siguiente ficha o `undefined` al acabar. */
  next(depth = 0): Obj | undefined {
    const s = this.src;
    for (;;) {
      while (this.i < s.length && WS.has(s[this.i])) this.i++;
      if (s[this.i] !== "%") break;
      const end = this.line();
      if (end.startsWith("%%EOF")) { this.i = s.length; return undefined; }
    }
    if (this.i >= s.length) return undefined;
    const c = s[this.i++];
    if (c === "(") return { s: this.string() };
    if (c === "<") {
      if (s[this.i] === "<") { this.i++; return { n: "<<", lit: false }; }
      if (s[this.i] === "~") { const e = s.indexOf("~>", this.i); this.i = e < 0 ? s.length : e + 2; return { s: "" }; }
      const e = s.indexOf(">", this.i);
      const hex = s.slice(this.i, e < 0 ? s.length : e).replace(/[^0-9a-fA-F]/g, "");
      this.i = e < 0 ? s.length : e + 1;
      let out = "";
      for (let k = 0; k < hex.length; k += 2) out += String.fromCharCode(parseInt((hex[k] ?? "0") + (hex[k + 1] ?? "0"), 16));
      return { s: out };
    }
    if (c === ">") { if (s[this.i] === ">") this.i++; return { n: ">>", lit: false }; }
    if (c === "[" || c === "]") return { n: c, lit: false };
    if (c === "{") {
      if (depth > MAX_DEPTH) throw new Error("El EPS está dañado: demasiados procedimientos anidados.");
      const body: Obj[] = [];
      for (;;) {
        const t = this.next(depth + 1);
        if (t === undefined || (isName(t) && !t.lit && t.n === "}")) break;
        body.push(t);
      }
      return { proc: body };
    }
    if (c === "}") return { n: "}", lit: false };
    if (c === "/") {
      const immediate = s[this.i] === "/";
      if (immediate) this.i++;
      return { n: this.word(), lit: !immediate };
    }
    this.i--;
    const w = this.word();
    if (!w) { this.i++; return this.next(depth); }
    if (/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(w)) return parseFloat(w);
    const radix = /^(\d{1,2})#([0-9a-zA-Z]+)$/.exec(w);
    if (radix) return parseInt(radix[2], +radix[1]);
    return { n: w, lit: false };
  }
  private word() {
    const s = this.src, a = this.i;
    while (this.i < s.length && !WS.has(s[this.i]) && !DELIM.has(s[this.i])) this.i++;
    return s.slice(a, this.i);
  }
  line() {
    const s = this.src, a = this.i;
    while (this.i < s.length && s[this.i] !== "\n" && s[this.i] !== "\r") this.i++;
    const out = s.slice(a, this.i);
    if (s[this.i] === "\r") this.i++;
    if (s[this.i] === "\n") this.i++;
    return out;
  }
  private string() {
    const s = this.src;
    let depth = 1, out = "";
    while (this.i < s.length) {
      const c = s[this.i++];
      if (c === "\\") {
        const n = s[this.i++];
        const esc: Record<string, string> = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" };
        if (n in esc) out += esc[n];
        else if (n >= "0" && n <= "7") {
          let oct = n;
          while (oct.length < 3 && s[this.i] >= "0" && s[this.i] <= "7") oct += s[this.i++];
          out += String.fromCharCode(parseInt(oct, 8));
        } else if (n === "\r") { if (s[this.i] === "\n") this.i++; }
        else if (n !== "\n") out += n;
      } else if (c === "(") { depth++; out += c; }
      else if (c === ")") { if (--depth === 0) break; out += c; }
      else out += c;
    }
    return out;
  }
}

// ---------- Estado gráfico ----------

interface Node { x: number; y: number; inX: number; inY: number; outX: number; outY: number }
interface Path { closed: boolean; nodes: Node[] }
interface GState {
  ctm: Matrix; color: string; space: string; alt: number;
  width: number; cap: number; join: number; miter: number; dash: number[];
  path: Path[]; point: [number, number] | null; clip: Path[] | null; font: Dict | null;
}
const clonePath = (p: Path[]) => p.map((s) => ({ closed: s.closed, nodes: s.nodes.map((n) => ({ ...n })) }));
const cloneState = (g: GState): GState => ({ ...g, ctm: [...g.ctm] as Matrix, dash: [...g.dash], path: clonePath(g.path), clip: g.clip && clonePath(g.clip), point: g.point && [...g.point] });

const hex = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, "0")).join("")}`;
const cmyk = (c: number, m: number, y: number, k: number) => hex((1 - c) * (1 - k), (1 - m) * (1 - k), (1 - y) * (1 - k));
const hsb = (h: number, s: number, v: number) => {
  const f = (n: number) => { const k = (n + h * 6) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return hex(f(5), f(3), f(1));
};
const componentsColor = (c: number[]) => (c.length >= 4 ? cmyk(c[0], c[1], c[2], c[3]) : c.length === 3 ? hex(c[0], c[1], c[2]) : hex(c[0] ?? 0, c[0] ?? 0, c[0] ?? 0));

// ---------- Intérprete ----------

/** Quita la cabecera binaria de los EPS con vista previa (DOS). */
export function epsSource(bytes: Uint8Array): string {
  let data = bytes;
  if (bytes[0] === 0xc5 && bytes[1] === 0xd0 && bytes[2] === 0xd3 && bytes[3] === 0xc6) {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const at = v.getUint32(4, true), len = v.getUint32(8, true);
    data = bytes.subarray(at, at + len);
  }
  let out = "";
  for (let i = 0; i < data.length; i += 0x8000) out += String.fromCharCode(...data.subarray(i, i + 0x8000));
  return out;
}

export function parseEps(source: string): EpsImportResult {
  if (!source.startsWith("%!")) throw new Error("El archivo no es un EPS válido.");
  const bb = /%%(?:HiRes)?BoundingBox:\s*(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)/.exec(source);
  const [llx, lly, urx, ury] = bb ? bb.slice(1, 5).map(Number) : [0, 0, 612, 792];
  const base: Matrix = [PX, 0, 0, -PX, -llx * PX, ury * PX];
  const scan = new Scanner(source);

  const stack: Obj[] = [];
  const layers: Layer[] = [];
  const skipped = new Set<string>();
  const unknown = new Set<string>();
  let ops = 0, depth = 0, seed = 1;
  let g: GState = { ctm: [...base] as Matrix, color: "#000000", space: "DeviceGray", alt: 1, width: 1, cap: 0, join: 0, miter: 10, dash: [], path: [], point: null, clip: null, font: null };
  const saved: GState[] = [];

  const push = (o: Obj) => { if (stack.length >= MAX_STACK) throw new Error("El EPS está dañado: la pila se desborda."); stack.push(o); };
  const pop = (): Obj => stack.pop() ?? null;
  const num = (): number => { const v = pop(); return typeof v === "number" && Number.isFinite(v) ? v : 0; };
  const nums = (n: number) => { const out: number[] = []; for (let i = 0; i < n; i++) out.unshift(num()); return out; };
  const bool = () => pop() === true;
  const array = (): Obj[] => { const v = pop(); return Array.isArray(v) ? v : isProc(v) ? v.proc : []; };
  const dictOf = (o: Obj): Dict => (o instanceof Map ? o : new Map());

  const system: Dict = new Map(), global: Dict = new Map(), user: Dict = new Map();
  const dicts: Dict[] = [system, global, user];
  const lookup = (n: string): Obj | undefined => { for (let i = dicts.length - 1; i >= 0; i--) { const v = dicts[i].get(n); if (v !== undefined) return v; } return undefined; };
  const where = (n: string) => { for (let i = dicts.length - 1; i >= 0; i--) if (dicts[i].has(n)) return dicts[i]; return null; };

  const tick = () => { if (++ops > MAX_OPS) throw new Error("El EPS es demasiado complejo para abrirlo."); };
  /** Ejecuta un objeto como lo hace `exec`. */
  const exec = (o: Obj): void => {
    tick();
    if (isProc(o)) return run(o.proc);
    if (isName(o) && !o.lit) return invoke(o.n);
    if (o && typeof o === "object" && "op" in o) return o.op();
    push(o);
  };
  const invoke = (n: string) => {
    const v = lookup(n);
    if (v === undefined) { unknown.add(n); return; }
    if (isProc(v)) run(v.proc); else if (v && typeof v === "object" && "op" in v) v.op(); else push(v);
  };
  const run = (body: Obj[]) => {
    if (++depth > MAX_DEPTH) throw new Error("El EPS está dañado: recursión sin fin.");
    try {
      for (const t of body) {
        tick();
        if (isName(t) && !t.lit) invoke(t.n); else if (t && typeof t === "object" && "op" in t) t.op(); else push(t);
      }
    } finally { depth--; }
  };
  const def = (n: string, fn: () => void) => system.set(n, { op: fn });
  const loop = (body: Obj, times: number, before?: (i: number) => void) => {
    for (let i = 0; i < times; i++) {
      tick();
      before?.(i);
      try { exec(body); } catch (e) { if (e instanceof Stop && e.kind === "exit") return; throw e; }
    }
  };

  // ----- pila -----
  def("pop", () => { pop(); });
  def("exch", () => { const a = pop(), b = pop(); push(a); push(b); });
  def("dup", () => { const a = pop(); push(a); push(a); });
  def("copy", () => {
    const top = pop();
    if (typeof top === "number") { if (top > 0) for (const v of stack.slice(-top)) push(v); return; }
    const from = pop();
    if (from instanceof Map && top instanceof Map) { for (const [k, v] of from) top.set(k, v); push(top); }
    else if (Array.isArray(from) && Array.isArray(top)) { from.forEach((v, i) => { top[i] = v; }); push(top.slice(0, from.length)); }
    else push(top);
  });
  def("index", () => { const n = num(); push(stack[stack.length - 1 - n] ?? null); });
  def("roll", () => {
    const j = num(), n = num();
    if (n <= 0 || n > stack.length) return;
    const part = stack.splice(stack.length - n, n), k = ((j % n) + n) % n;
    for (const v of [...part.slice(n - k), ...part.slice(0, n - k)]) push(v);
  });
  def("clear", () => { stack.length = 0; });
  def("count", () => push(stack.length));
  const toMark = () => { for (let i = stack.length - 1; i >= 0; i--) if (isMark(stack[i])) return stack.length - 1 - i; return stack.length; };
  def("mark", () => push(MARK));
  def("counttomark", () => push(toMark()));
  def("cleartomark", () => { const n = toMark(); stack.length = Math.max(0, stack.length - n - 1); });
  def("[", () => push(MARK));
  def("]", () => { const n = toMark(); const items = stack.splice(stack.length - n, n); stack.pop(); push(items); });
  def("<<", () => push(MARK));
  def(">>", () => { const n = toMark(); const items = stack.splice(stack.length - n, n); stack.pop(); const d: Dict = new Map(); for (let i = 0; i + 1 < items.length; i += 2) d.set(keyOf(items[i]), items[i + 1]); push(d); });

  // ----- números y lógica -----
  const bin = (n: string, f: (a: number, b: number) => number) => def(n, () => { const b = num(), a = num(); push(f(a, b)); });
  const un = (n: string, f: (a: number) => number) => def(n, () => push(f(num())));
  bin("add", (a, b) => a + b); bin("sub", (a, b) => a - b); bin("mul", (a, b) => a * b); bin("div", (a, b) => a / (b || 1e-12));
  bin("idiv", (a, b) => Math.trunc(a / (b || 1))); bin("mod", (a, b) => a % (b || 1)); bin("exp", Math.pow);
  bin("atan", (a, b) => ((Math.atan2(a, b) * 180) / Math.PI + 360) % 360); bin("bitshift", (a, b) => (b >= 0 ? a << b : a >>> -b));
  un("neg", (a) => -a); un("abs", Math.abs); un("round", Math.round); un("floor", Math.floor); un("ceiling", Math.ceil); un("truncate", Math.trunc);
  un("sqrt", (a) => Math.sqrt(Math.max(0, a))); un("ln", Math.log); un("log", Math.log10);
  un("sin", (a) => Math.sin((a * Math.PI) / 180)); un("cos", (a) => Math.cos((a * Math.PI) / 180));
  def("rand", () => { seed = (seed * 16807) % 2147483647; push(seed); });
  def("srand", () => { seed = num() || 1; });
  def("rrand", () => push(seed));
  const cmp = (n: string, f: (d: number) => boolean) => def(n, () => {
    const b = pop(), a = pop();
    const d = typeof a === "number" && typeof b === "number" ? a - b : keyOf(a) === keyOf(b) && (typeof a !== "object" || isName(a!) || isStr(a!) || a === b) ? 0 : keyOf(a) < keyOf(b) ? -1 : 1;
    push(f(d));
  });
  cmp("eq", (d) => d === 0); cmp("ne", (d) => d !== 0); cmp("gt", (d) => d > 0); cmp("ge", (d) => d >= 0); cmp("lt", (d) => d < 0); cmp("le", (d) => d <= 0);
  const logic = (n: string, b: (x: boolean, y: boolean) => boolean, i: (x: number, y: number) => number) => def(n, () => { const y = pop(), x = pop(); push(typeof x === "boolean" ? b(x, y === true) : i(Number(x), Number(y))); });
  logic("and", (a, b) => a && b, (a, b) => a & b); logic("or", (a, b) => a || b, (a, b) => a | b); logic("xor", (a, b) => a !== b, (a, b) => a ^ b);
  def("not", () => { const v = pop(); push(typeof v === "boolean" ? !v : ~Number(v)); });
  system.set("true", true); system.set("false", false); system.set("null", null);

  // ----- control -----
  def("exec", () => exec(pop()));
  def("if", () => { const p = pop(); if (bool()) exec(p); });
  def("ifelse", () => { const no = pop(), yes = pop(); exec(bool() ? yes : no); });
  def("for", () => { const p = pop(), limit = num(), step = num(), start = num(); const n = step ? Math.floor((limit - start) / step + 1e-9) + 1 : 0; loop(p, Math.max(0, Math.min(n, 100_000)), (i) => push(start + i * step)); });
  def("repeat", () => { const p = pop(); loop(p, Math.max(0, Math.min(num(), 100_000))); });
  def("loop", () => loop(pop(), 100_000));
  def("forall", () => {
    const p = pop(), o = pop();
    const items: Obj[][] = Array.isArray(o) ? o.map((v) => [v]) : isProc(o) ? o.proc.map((v) => [v]) : o instanceof Map ? [...o].map(([k, v]) => [{ n: k, lit: true }, v]) : isStr(o) ? [...o.s].map((c) => [c.charCodeAt(0)]) : [];
    loop(p, items.length, (i) => items[i].forEach(push));
  });
  def("exit", () => { throw new Stop("exit"); });
  def("stop", () => { throw new Stop("stop"); });
  def("quit", () => { throw new Stop("quit"); });
  def("stopped", () => { const p = pop(); try { exec(p); push(false); } catch (e) { if (e instanceof Stop && e.kind === "stop") push(true); else throw e; } });

  // ----- tipos, textos y matrices de datos -----
  def("cvi", () => { const v = pop(); push(Math.trunc(typeof v === "number" ? v : Number(keyOf(v)) || 0)); });
  def("cvr", () => { const v = pop(); push(typeof v === "number" ? v : Number(keyOf(v)) || 0); });
  def("cvn", () => push({ n: keyOf(pop()), lit: true }));
  def("cvs", () => { pop(); push({ s: keyOf(pop()) }); });
  def("cvrs", () => { pop(); const base2 = num(); push({ s: num().toString(base2 || 10).toUpperCase() }); });
  def("cvlit", () => { const v = pop(); push(isProc(v) ? v.proc : isName(v) ? { n: v.n, lit: true } : v); });
  def("cvx", () => { const v = pop(); push(Array.isArray(v) ? { proc: v } : isName(v) ? { n: v.n, lit: false } : v); });
  def("xcheck", () => { const v = pop(); push(isProc(v) || (isName(v) && !v.lit)); });
  def("type", () => { const v = pop(); push({ n: typeof v === "number" ? (Number.isInteger(v) ? "integertype" : "realtype") : typeof v === "boolean" ? "booleantype" : v === null ? "nulltype" : isName(v) ? "nametype" : isStr(v) ? "stringtype" : Array.isArray(v) || isProc(v) ? "arraytype" : v instanceof Map ? "dicttype" : "operatortype", lit: false }); });
  for (const n of ["bind", "readonly", "executeonly", "noaccess"]) def(n, () => {});
  def("string", () => push({ s: "\0".repeat(Math.max(0, Math.min(num(), 1 << 20))) }));
  def("array", () => push(new Array(Math.max(0, Math.min(num(), 100_000))).fill(null)));
  def("length", () => { const v = pop(); push(Array.isArray(v) ? v.length : isProc(v) ? v.proc.length : isStr(v) ? v.s.length : v instanceof Map ? v.size : isName(v) ? v.n.length : 0); });
  def("get", () => { const k = pop(), o = pop(); push(o instanceof Map ? (o.get(keyOf(k)) ?? null) : isStr(o) ? o.s.charCodeAt(Number(k)) : Array.isArray(o) ? o[Number(k)] : isProc(o) ? o.proc[Number(k)] : null); });
  def("put", () => { const v = pop(), k = pop(), o = pop(); if (o instanceof Map) o.set(keyOf(k), v); else if (Array.isArray(o)) o[Number(k)] = v; else if (isProc(o)) o.proc[Number(k)] = v; else if (isStr(o)) o.s = o.s.slice(0, Number(k)) + String.fromCharCode(Number(v)) + o.s.slice(Number(k) + 1); });
  def("getinterval", () => { const n = num(), i = num(), o = pop(); push(isStr(o) ? { s: o.s.slice(i, i + n) } : Array.isArray(o) ? o.slice(i, i + n) : isProc(o) ? { proc: o.proc.slice(i, i + n) } : null); });
  def("putinterval", () => { const from = pop(), i = num(), o = pop(); if (isStr(o) && isStr(from)) o.s = o.s.slice(0, i) + from.s + o.s.slice(i + from.s.length); else if (Array.isArray(o) && Array.isArray(from)) from.forEach((v, k) => { o[i + k] = v; }); });
  def("astore", () => { const a = array(); for (let i = a.length - 1; i >= 0; i--) a[i] = pop(); push(a); });
  def("aload", () => { const a = pop(); for (const v of Array.isArray(a) ? a : isProc(a) ? a.proc : []) push(v); push(a); });
  def("search", () => { const seek = pop(), str = pop(); if (!isStr(seek) || !isStr(str)) { push(str); return push(false); } const i = str.s.indexOf(seek.s); if (i < 0) { push(str); push(false); } else { push({ s: str.s.slice(i + seek.s.length) }); push(seek); push({ s: str.s.slice(0, i) }); push(true); } });
  def("anchorsearch", () => { const seek = pop(), str = pop(); if (isStr(seek) && isStr(str) && str.s.startsWith(seek.s)) { push({ s: str.s.slice(seek.s.length) }); push(seek); push(true); } else { push(str); push(false); } });
  def("token", () => { const str = pop(); if (!isStr(str)) return push(false); const sc = new Scanner(str.s); const t = sc.next(); if (t === undefined) return push(false); push({ s: str.s.slice(sc.i) }); push(t); push(true); });

  // ----- diccionarios -----
  def("dict", () => { pop(); push(new Map()); });
  def("def", () => { const v = pop(), k = pop(); dicts[dicts.length - 1].set(keyOf(k), v); });
  def("begin", () => { if (dicts.length < 50) dicts.push(dictOf(pop())); });
  def("end", () => { if (dicts.length > 3) dicts.pop(); });
  def("load", () => { const k = keyOf(pop()); push(lookup(k) ?? null); });
  def("store", () => { const v = pop(), k = keyOf(pop()); (where(k) ?? dicts[dicts.length - 1]).set(k, v); });
  def("known", () => { const k = keyOf(pop()), d = pop(); push(d instanceof Map && d.has(k)); });
  def("undef", () => { const k = keyOf(pop()), d = pop(); if (d instanceof Map) d.delete(k); });
  def("where", () => { const d = where(keyOf(pop())); if (d) { push(d); push(true); } else push(false); });
  def("currentdict", () => push(dicts[dicts.length - 1]));
  def("countdictstack", () => push(dicts.length));
  def("maxlength", () => { pop(); push(1000); });
  system.set("systemdict", system); system.set("userdict", user); system.set("globaldict", global);
  system.set("statusdict", new Map()); system.set("errordict", new Map()); system.set("$error", new Map()); system.set("FontDirectory", new Map());
  system.set("languagelevel", 2); system.set("version", { s: "3010" }); system.set("product", { s: "Estudio" }); system.set("revision", 0);

  // ----- archivos y datos en línea -----
  def("currentfile", () => push(FILE));
  def("closefile", () => { pop(); });
  def("flushfile", () => { pop(); });
  def("filter", () => { pop(); if (stack.at(-1) instanceof Map) pop(); push(FILE); });
  def("eexec", () => {
    pop();
    // Tipografía cifrada incrustada: se salta entera.
    const at = source.indexOf("cleartomark", scan.i);
    scan.i = at < 0 ? source.length : at + "cleartomark".length;
  });
  const readHex = (n: number) => { let out = ""; while (out.length < n * 2 && scan.i < source.length) { const c = source[scan.i++]; if (/[0-9a-fA-F]/.test(c)) out += c; else if (c === ">") break; } return out; };
  def("readhexstring", () => { const s = pop(), f = pop(); const n = isStr(s) ? s.s.length : 0; if (f === FILE) readHex(n); push({ s: "\0".repeat(n) }); push(true); });
  def("readstring", () => { const s = pop(), f = pop(); const n = isStr(s) ? s.s.length : 0; if (f === FILE) scan.i += n + 1; push({ s: "\0".repeat(n) }); push(true); });
  def("readline", () => { pop(); pop(); push({ s: scan.line() }); push(true); });
  const image = (mask: boolean, color: boolean) => {
    skipped.add("imágenes incrustadas");
    let w = 0, h = 0, bits = 1, comps = 1, src: Obj = null;
    const top = stack.at(-1);
    if (!color && top instanceof Map) {
      pop(); w = Number(top.get("Width")); h = Number(top.get("Height")); bits = Number(top.get("BitsPerComponent") ?? 1); src = top.get("DataSource") ?? null;
      comps = mask ? 1 : g.space === "DeviceRGB" ? 3 : g.space === "DeviceCMYK" ? 4 : 1;
    } else {
      let multi = false;
      if (color) { comps = num(); multi = bool(); }
      const procs: Obj[] = [];
      for (let i = 0; i < (multi ? comps : 1); i++) procs.push(pop());
      src = procs[0]; pop(); // matriz
      if (mask) pop(); else bits = num();
      h = num(); w = num();
      if (multi) comps = 1;
    }
    let left = Math.ceil((w * comps * bits) / 8) * h;
    if (isProc(src)) while (left > 0 && scan.i < source.length) { exec(src); const s = pop(); if (!isStr(s) || !s.s.length) break; left -= s.s.length; }
    else if (src === FILE) {
      // Datos tras el operador (con filtros): se saltan hasta la siguiente marca conocida.
      const m = /~>|%%EndData|%%EndBinary|>\r?\n/.exec(source.slice(scan.i));
      scan.i += m ? m.index + m[0].length : left * 2;
    }
  };
  def("image", () => image(false, false));
  def("imagemask", () => image(true, false));
  def("colorimage", () => image(false, true));

  // ----- matrices -----
  const readMatrix = (a: Obj[]): Matrix => [0, 1, 2, 3, 4, 5].map((i) => Number(a[i]) || 0) as Matrix;
  const writeMatrix = (a: Obj[], m: Matrix) => { m.forEach((v, i) => { a[i] = v; }); return a; };
  const invert = ([a, b, c, d, e, f]: Matrix): Matrix => { const det = a * d - b * c || 1e-12; return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det]; };
  const apply = (m: Matrix, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const delta = (m: Matrix, x: number, y: number): [number, number] => [m[0] * x + m[2] * y, m[1] * x + m[3] * y];
  // La matriz que ve el archivo es relativa a la página: la nuestra (voltear y escalar) queda aparte.
  const userCtm = () => multiply(invert(base), g.ctm);
  def("matrix", () => push([1, 0, 0, 1, 0, 0]));
  def("identmatrix", () => push(writeMatrix(array(), [1, 0, 0, 1, 0, 0])));
  def("currentmatrix", () => push(writeMatrix(array(), userCtm())));
  def("defaultmatrix", () => push(writeMatrix(array(), [1, 0, 0, 1, 0, 0])));
  def("setmatrix", () => { g.ctm = multiply(base, readMatrix(array())); });
  def("concat", () => { g.ctm = multiply(g.ctm, readMatrix(array())); });
  const withOptionalMatrix = (make: (x: number, y: number) => Matrix, args: number) => () => {
    const target = Array.isArray(stack.at(-1)) ? array() : null;
    const v = nums(args), m = make(v[0], v[1] ?? v[0]);
    if (target) push(writeMatrix(target, m)); else g.ctm = multiply(g.ctm, m);
  };
  def("translate", withOptionalMatrix((x, y) => [1, 0, 0, 1, x, y], 2));
  def("scale", withOptionalMatrix((x, y) => [x, 0, 0, y, 0, 0], 2));
  def("rotate", withOptionalMatrix((deg) => { const r = (deg * Math.PI) / 180; return [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]; }, 1));
  def("concatmatrix", () => { const out = array(), b = readMatrix(array()), a = readMatrix(array()); push(writeMatrix(out, multiply(b, a))); });
  def("invertmatrix", () => { const out = array(), a = readMatrix(array()); push(writeMatrix(out, invert(a))); });
  const transformOp = (n: string, f: typeof apply, inverse: boolean) => def(n, () => {
    const m = Array.isArray(stack.at(-1)) ? readMatrix(array()) : userCtm();
    const [x, y] = nums(2);
    f(inverse ? invert(m) : m, x, y).forEach(push);
  });
  transformOp("transform", apply, false); transformOp("itransform", apply, true); transformOp("dtransform", delta, false); transformOp("idtransform", delta, true);

  // ----- trazados (se guardan ya en coordenadas de documento) -----
  const moveTo = (x: number, y: number) => {
    const [px, py] = apply(g.ctm, x, y);
    const last = g.path.at(-1);
    if (last && !last.closed && last.nodes.length === 1) g.path.pop();
    g.path.push({ closed: false, nodes: [{ x: px, y: py, inX: 0, inY: 0, outX: 0, outY: 0 }] });
    g.point = [px, py];
  };
  const openPath = (): Path => {
    let last = g.path.at(-1);
    if (!last || last.closed) { const [x, y] = g.point ?? apply(g.ctm, 0, 0); last = { closed: false, nodes: [{ x, y, inX: 0, inY: 0, outX: 0, outY: 0 }] }; g.path.push(last); }
    return last;
  };
  const lineDev = (x: number, y: number) => { openPath().nodes.push({ x, y, inX: 0, inY: 0, outX: 0, outY: 0 }); g.point = [x, y]; };
  const curveDev = (x1: number, y1: number, x2: number, y2: number, x: number, y: number) => {
    const p = openPath(), prev = p.nodes[p.nodes.length - 1];
    prev.outX = x1 - prev.x; prev.outY = y1 - prev.y;
    p.nodes.push({ x, y, inX: x2 - x, inY: y2 - y, outX: 0, outY: 0 });
    g.point = [x, y];
  };
  const userPoint = (): [number, number] => (g.point ? apply(invert(g.ctm), g.point[0], g.point[1]) : [0, 0]);
  const lineTo = (x: number, y: number) => lineDev(...apply(g.ctm, x, y));
  const curveTo = (c: number[]) => curveDev(...apply(g.ctm, c[0], c[1]), ...apply(g.ctm, c[2], c[3]), ...apply(g.ctm, c[4], c[5]));
  const closePath = () => {
    const p = g.path.at(-1);
    if (!p || p.closed) return;
    const a = p.nodes[0], z = p.nodes[p.nodes.length - 1];
    if (p.nodes.length > 1 && Math.hypot(a.x - z.x, a.y - z.y) < 0.01) { a.inX = z.inX; a.inY = z.inY; p.nodes.pop(); }
    p.closed = true;
    g.point = [a.x, a.y];
  };
  const arc = (cx: number, cy: number, r: number, a0: number, a1: number, ccw: boolean) => {
    let sweep = a1 - a0;
    if (ccw) while (sweep < 0) sweep += 360; else while (sweep > 0) sweep -= 360;
    sweep = Math.max(-360, Math.min(360, sweep));
    const n = Math.max(1, Math.ceil(Math.abs(sweep) / 90 - 1e-6)), step = (sweep / n) * (Math.PI / 180), k = (4 / 3) * Math.tan(step / 4);
    let a = (a0 * Math.PI) / 180;
    const at = (t: number): [number, number] => [cx + r * Math.cos(t), cy + r * Math.sin(t)];
    const [sx, sy] = at(a);
    if (g.point) lineTo(sx, sy); else moveTo(sx, sy);
    for (let i = 0; i < n; i++, a += step) {
      const [x0, y0] = at(a), [x1, y1] = at(a + step);
      curveTo([x0 - k * r * Math.sin(a), y0 + k * r * Math.cos(a), x1 + k * r * Math.sin(a + step), y1 - k * r * Math.cos(a + step), x1, y1]);
    }
  };
  def("newpath", () => { g.path = []; g.point = null; });
  def("moveto", () => { const [x, y] = nums(2); moveTo(x, y); });
  def("lineto", () => { const [x, y] = nums(2); lineTo(x, y); });
  def("curveto", () => curveTo(nums(6)));
  def("rmoveto", () => { const [dx, dy] = nums(2), [x, y] = userPoint(); moveTo(x + dx, y + dy); });
  def("rlineto", () => { const [dx, dy] = nums(2), [x, y] = userPoint(); lineTo(x + dx, y + dy); });
  def("rcurveto", () => { const c = nums(6), [x, y] = userPoint(); curveTo(c.map((v, i) => v + (i % 2 ? y : x))); });
  def("closepath", closePath);
  def("arc", () => { const [cx, cy, r, a0, a1] = nums(5); arc(cx, cy, r, a0, a1, true); });
  def("arcn", () => { const [cx, cy, r, a0, a1] = nums(5); arc(cx, cy, r, a0, a1, false); });
  const arcTo = () => {
    const [x1, y1, x2, y2, r] = nums(5), [x0, y0] = userPoint();
    const u = [x0 - x1, y0 - y1], v = [x2 - x1, y2 - y1], lu = Math.hypot(u[0], u[1]), lv = Math.hypot(v[0], v[1]);
    const cross = u[0] * v[1] - u[1] * v[0];
    if (!lu || !lv || Math.abs(cross) < 1e-9 || r <= 0) { lineTo(x1, y1); return [x1, y1, x1, y1]; }
    const half = Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / (lu * lv)))) / 2, t = r / Math.tan(half);
    const t1 = [x1 + (u[0] / lu) * t, y1 + (u[1] / lu) * t], t2 = [x1 + (v[0] / lv) * t, y1 + (v[1] / lv) * t];
    const bis = [u[0] / lu + v[0] / lv, u[1] / lu + v[1] / lv], lb = Math.hypot(bis[0], bis[1]), d = r / Math.sin(half);
    const c = [x1 + (bis[0] / lb) * d, y1 + (bis[1] / lb) * d];
    const deg = (p: number[]) => (Math.atan2(p[1] - c[1], p[0] - c[0]) * 180) / Math.PI;
    arc(c[0], c[1], r, deg(t1), deg(t2), cross < 0);
    return [...t1, ...t2];
  };
  def("arct", () => { arcTo(); });
  def("arcto", () => { arcTo().forEach(push); });
  def("currentpoint", () => userPoint().forEach(push));
  def("pathbbox", () => {
    const m = invert(g.ctm), pts = g.path.flatMap((p) => p.nodes).map((n) => apply(m, n.x, n.y));
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    for (const v of pts.length ? [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] : [0, 0, 0, 0]) push(v);
  });
  for (const n of ["flattenpath", "reversepath", "strokepath", "charpath"]) def(n, () => { if (n === "charpath") { pop(); pop(); } });

  // ----- pintar -----
  const asSubpaths = (paths: Path[]): Subpath[] => paths.filter((p) => p.nodes.length > 1).map((p) => ({ closed: p.closed, nodes: p.nodes.map((n): Anchor => ({ ...n })) }));
  const same = (a: PathLayer, subs: Subpath[], x: number, y: number) =>
    Math.abs(a.x - x) < 0.01 && Math.abs(a.y - y) < 0.01 && JSON.stringify(a.subpaths) === JSON.stringify(subs);
  const emit = (paths: Path[], patch: Partial<PathLayer>, kind: "fill" | "stroke") => {
    const abs = asSubpaths(paths);
    if (!abs.length) return;
    if (layers.length >= MAX_SHAPES) throw new Error("El EPS tiene demasiados objetos para abrirlo.");
    const b = boundsOf(abs), subs = transformSubpaths(abs, [1, 0, 0, 1, -b.x, -b.y]);
    const last = layers.at(-1);
    // Relleno y borde del mismo contorno son un solo objeto.
    if (kind === "stroke" && last?.kind === "path" && !last.stroke && same(last, subs, b.x, b.y)) { layers[layers.length - 1] = { ...last, ...patch }; return; }
    layers.push(newPathLayer({ name: `Trazado ${layers.length + 1}`, subpaths: subs, x: b.x, y: b.y, fill: null, stroke: null, ...patch }));
  };
  const scaleOf = () => Math.sqrt(Math.abs(g.ctm[0] * g.ctm[3] - g.ctm[1] * g.ctm[2])) || 1;
  const strokeStyle = (): Partial<PathLayer> => {
    const k = scaleOf();
    return { stroke: g.color, strokeWidth: (g.width || 0.25) * k, cap: (["butt", "round", "square"] as const)[g.cap] ?? "butt", join: (["miter", "round", "bevel"] as const)[g.join] ?? "miter", miterLimit: g.miter, dash: g.dash.map((d) => d * k) };
  };
  const endPath = () => { g.path = []; g.point = null; };
  def("fill", () => { emit(g.path, { fill: g.color, fillRule: "nonzero" }, "fill"); endPath(); });
  def("eofill", () => { emit(g.path, { fill: g.color, fillRule: "evenodd" }, "fill"); endPath(); });
  def("stroke", () => { emit(g.path, strokeStyle(), "stroke"); endPath(); });
  const rects = (): Path[] => {
    let list: number[];
    if (Array.isArray(stack.at(-1))) list = array().map(Number);
    else list = nums(4);
    const out: Path[] = [];
    for (let i = 0; i + 3 < list.length; i += 4) {
      const [x, y, w, h] = list.slice(i, i + 4);
      out.push({ closed: true, nodes: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([a, b]) => { const [px, py] = apply(g.ctm, a, b); return { x: px, y: py, inX: 0, inY: 0, outX: 0, outY: 0 }; }) });
    }
    return out;
  };
  def("rectfill", () => emit(rects(), { fill: g.color }, "fill"));
  def("rectstroke", () => emit(rects(), strokeStyle(), "stroke"));
  def("rectclip", () => { g.clip = rects(); endPath(); });
  def("clip", () => { g.clip = clonePath(g.path); });
  def("eoclip", () => { g.clip = clonePath(g.path); });
  def("clippath", () => { const w = urx - llx, h = ury - lly; g.path = []; const c = [[llx, lly], [llx + w, lly], [llx + w, lly + h], [llx, lly + h]].map(([x, y]) => apply(base, x, y)); g.path.push({ closed: true, nodes: c.map(([x, y]) => ({ x, y, inX: 0, inY: 0, outX: 0, outY: 0 })) }); });

  /** Degradado lineal o radial sobre el recorte vigente. */
  def("shfill", () => {
    const sh = pop();
    if (!(sh instanceof Map) || !g.clip) return void skipped.add("un degradado");
    const type = Number(sh.get("ShadingType")), coords = (sh.get("Coords") as Obj[] | undefined)?.map(Number) ?? [];
    const space = sh.get("ColorSpace");
    const stops: { offset: number; color: string }[] = [];
    const color = (v: Obj | undefined) => componentsColor(Array.isArray(v) ? v.map(Number) : [0]);
    const fn = sh.get("Function");
    if (fn instanceof Map && Number(fn.get("FunctionType")) === 2) stops.push({ offset: 0, color: color(fn.get("C0")) }, { offset: 1, color: color(fn.get("C1")) });
    else if (fn instanceof Map && Number(fn.get("FunctionType")) === 3) {
      const parts = (fn.get("Functions") as Obj[]) ?? [], bounds = ((fn.get("Bounds") as Obj[]) ?? []).map(Number);
      parts.forEach((p, i) => {
        if (!(p instanceof Map)) return;
        stops.push({ offset: i ? bounds[i - 1] : 0, color: color(p.get("C0")) });
        if (i === parts.length - 1) stops.push({ offset: 1, color: color(p.get("C1")) });
      });
    }
    if ((type !== 2 && type !== 3) || !stops.length || !space) return void skipped.add("un degradado");
    const [x0, y0] = apply(g.ctm, coords[0] ?? 0, coords[1] ?? 0);
    const [x1, y1] = type === 2 ? apply(g.ctm, coords[2] ?? 0, coords[3] ?? 0) : apply(g.ctm, coords[3] ?? 0, coords[4] ?? 0);
    const abs = asSubpaths(g.clip);
    if (!abs.length) return;
    const b = boundsOf(abs);
    let paint: Gradient;
    if (type === 3) {
      const half = Math.hypot(b.width, b.height) / 2 || 1;
      paint = { type: "radial", angle: 0, stops, scale: Math.min(4, Math.max(0.1, ((coords[5] ?? 1) * scaleOf()) / half)) };
    } else {
      const angle = (Math.atan2(y1 - y0, x1 - x0) * 180) / Math.PI;
      const a = (angle * Math.PI) / 180, half = (Math.abs(b.width * Math.cos(a)) + Math.abs(b.height * Math.sin(a))) / 2 || 1;
      paint = { type: "linear", angle, stops, scale: Math.min(4, Math.max(0.1, Math.hypot(x1 - x0, y1 - y0) / 2 / half)) };
    }
    emit(g.clip, { fill: paint as Paint }, "fill");
  });

  // ----- estado -----
  def("gsave", () => { if (saved.length < 500) saved.push(cloneState(g)); });
  def("grestore", () => { g = saved.pop() ?? g; });
  def("grestoreall", () => { if (saved.length) g = saved[0]; saved.length = 0; });
  def("save", () => { saved.push(cloneState(g)); push({ n: `save:${saved.length - 1}`, lit: true }); });
  def("restore", () => { const t = pop(); const i = isName(t) ? Number(t.n.slice(5)) : NaN; if (saved[i]) { g = saved[i]; saved.length = i; } });
  def("setlinewidth", () => { g.width = Math.abs(num()); });
  def("currentlinewidth", () => push(g.width));
  def("setlinecap", () => { g.cap = num(); });
  def("setlinejoin", () => { g.join = num(); });
  def("setmiterlimit", () => { g.miter = num(); });
  def("setdash", () => { pop(); g.dash = array().map(Number).filter((n) => n >= 0).slice(0, 32); });
  def("setgray", () => { const v = num(); g.color = hex(v, v, v); g.space = "DeviceGray"; });
  def("setrgbcolor", () => { const [r, gg, b] = nums(3); g.color = hex(r, gg, b); g.space = "DeviceRGB"; });
  def("setcmykcolor", () => { const [c, m, y, k] = nums(4); g.color = cmyk(c, m, y, k); g.space = "DeviceCMYK"; });
  def("sethsbcolor", () => { const [h, s, b] = nums(3); g.color = hsb(h, s, b); });
  def("currentgray", () => push(parseInt(g.color.slice(1, 3), 16) / 255));
  def("currentrgbcolor", () => [1, 3, 5].forEach((i) => push(parseInt(g.color.slice(i, i + 2), 16) / 255)));
  def("currentcmykcolor", () => { const [r, gg, b] = [1, 3, 5].map((i) => parseInt(g.color.slice(i, i + 2), 16) / 255); for (const v of [1 - r, 1 - gg, 1 - b, 0]) push(v); });
  def("setcolorspace", () => {
    const v = pop();
    const name = keyOf(Array.isArray(v) ? v[0] : v);
    g.space = name;
    // Tinta plana: se guarda cuántos componentes tiene su alternativa.
    if (name === "Separation" && Array.isArray(v)) g.alt = keyOf(v[2]) === "DeviceCMYK" ? 4 : 1;
    g.color = "#000000";
  });
  const setColor = () => {
    const n = g.space === "DeviceCMYK" ? 4 : g.space === "DeviceRGB" || g.space === "CIEBasedABC" ? 3 : g.space === "Pattern" ? 0 : 1;
    if (!n) { skipped.add("un motivo de relleno"); pop(); return; }
    const c = nums(n);
    g.color = g.space === "Separation" || g.space === "DeviceN" ? hex(1 - c[0], 1 - c[0], 1 - c[0]) : componentsColor(c);
  };
  def("setcolor", setColor); def("setcustomcolor", () => { const tint = num(), c = array(); const v = c.slice(0, 4).map((x) => Number(x) * tint); if (v.length === 4) g.color = cmyk(v[0], v[1], v[2], v[3]); });
  def("setpattern", () => { pop(); skipped.add("un motivo de relleno"); });
  def("makepattern", () => { pop(); });

  // ----- texto -----
  const fontDict = (name: string, size: number): Dict => new Map<string, Obj>([["FontName", { n: name, lit: true }], ["size", size]]);
  def("findfont", () => push(fontDict(keyOf(pop()), 1)));
  const scaled = (f: Obj, s: number): Dict => { const d = new Map(dictOf(f)); d.set("size", Number(d.get("size") ?? 1) * s); return d; };
  def("scalefont", () => { const s = num(); push(scaled(pop(), s)); });
  def("makefont", () => { const m = array(); push(scaled(pop(), Math.abs(Number(m[3]) || Number(m[0]) || 1))); });
  def("setfont", () => { g.font = dictOf(pop()); });
  def("currentfont", () => push(g.font ?? fontDict("Helvetica", 1)));
  def("selectfont", () => { const s = pop(), name = keyOf(pop()); g.font = scaled(fontDict(name, 1), Array.isArray(s) ? Math.abs(Number(s[3]) || 1) : Number(s)); });
  def("definefont", () => { const d = dictOf(pop()), name = keyOf(pop()); if (!d.has("FontName")) d.set("FontName", { n: name, lit: true }); if (!d.has("size")) d.set("size", 1); push(d); });
  def("composefont", () => { pop(); pop(); push(fontDict("Helvetica", 1)); pop(); });
  def("findresource", () => { const cat = keyOf(pop()), key = keyOf(pop()); push(cat === "Font" ? fontDict(key, 1) : new Map()); });
  def("defineresource", () => { pop(); const v = pop(); pop(); push(v); });
  def("resourcestatus", () => { pop(); pop(); push(false); });
  def("resourceforall", () => { pop(); pop(); pop(); pop(); });
  const size = () => Number(g.font?.get("size") ?? 12) || 12;
  const textWidth = (s: string) => s.length * size() * 0.55;
  def("stringwidth", () => { const s = pop(); push(isStr(s) ? textWidth(s.s) : 0); push(0); });
  const showText = (s: string) => {
    const [x, y] = userPoint();
    const printable = s.replace(/[^\x20-\x7e\xa0-\xff]/g, "");
    if (printable.trim()) {
      const [px, py] = apply(g.ctm, x, y);
      const [ux, uy] = delta(g.ctm, 1, 0), px2 = size() * scaleOf(), angle = (Math.atan2(uy, ux) * 180) / Math.PI;
      const name = keyOf(g.font?.get("FontName") ?? { n: "Helvetica", lit: true }).replace(/^[A-Z]{6}\+/, "");
      const last = layers.at(-1);
      // Letras sueltas seguidas en la misma línea se juntan en un solo texto.
      if (last?.kind === "text" && Math.abs(angle) < 0.5 && Math.abs(last.y + last.fontSize * 0.8 - py) < 0.5 && last.fontSize === px2 && last.color === g.color && px - (last.x + last.text.length * px2 * 0.55) < px2 * 0.3 && px > last.x) {
        layers[layers.length - 1] = { ...last, text: last.text + printable };
      } else {
        layers.push({ ...newTextLayer({ x: px, y: py - px2 * 0.8, text: printable, fontSize: px2, color: g.color }), bold: /bold/i.test(name), italic: /italic|oblique/i.test(name), fontFamily: `${name.split("-")[0]}, system-ui, sans-serif`, ...(Math.abs(angle) >= 0.5 ? { rotation: angle } : {}) });
      }
      skipped.add("el texto es aproximado (revísalo)");
    }
    if (g.point) g.point = apply(g.ctm, x + textWidth(s), y);
  };
  const str = () => { const s = pop(); return isStr(s) ? s.s : ""; };
  def("show", () => showText(str()));
  def("ashow", () => { const s = str(); nums(2); showText(s); });
  def("widthshow", () => { const s = str(); nums(3); showText(s); });
  def("awidthshow", () => { const s = str(); nums(5); showText(s); });
  def("kshow", () => { const s = str(); pop(); showText(s); });
  def("xshow", () => { pop(); showText(str()); });
  def("yshow", () => { pop(); showText(str()); });
  def("xyshow", () => { pop(); showText(str()); });
  def("glyphshow", () => { pop(); skipped.add("texto con tipografía incrustada"); });

  // ----- sin efecto aquí -----
  const ignore = (n: string, args: number) => def(n, () => { for (let i = 0; i < args; i++) pop(); });
  ignore("showpage", 0); ignore("initgraphics", 0); ignore("erasepage", 0); ignore("copypage", 0);
  for (const n of ["setpagedevice", "setflat", "setstrokeadjust", "setoverprint", "setsmoothness", "setrenderingintent", "setpacking", "setglobal", "setcachedevice2", "settransfer", "setblackgeneration", "setundercolorremoval", "setcolorrendering", "setuserparams", "setsystemparams", "=", "==", "print"]) ignore(n, 1);
  ignore("setscreen", 3); ignore("setcharwidth", 2); ignore("setcachedevice", 6); ignore("setcolortransfer", 4);
  ignore("flush", 0); ignore("pstack", 0); ignore("stack", 0);
  def("pdfmark", () => { const n = toMark(); stack.length = Math.max(0, stack.length - n - 1); });
  def("currentpacking", () => push(false)); def("currentglobal", () => push(false)); def("gcheck", () => { pop(); push(false); });
  def("currentflat", () => push(1)); def("currentpagedevice", () => push(new Map()));
  def("vmstatus", () => { push(0); push(0); push(1e8); });
  def("usertime", () => push(0)); def("realtime", () => push(0));

  try {
    for (let t = scan.next(); t !== undefined; t = scan.next()) {
      tick();
      if (isName(t) && !t.lit) invoke(t.n); else push(t);
    }
  } catch (e) {
    if (!(e instanceof Stop)) {
      if (!layers.length) throw e;
      skipped.add("una parte del archivo que no se pudo leer");
    }
  }
  if (!layers.length && unknown.size) skipped.add(`órdenes no admitidas (${[...unknown].slice(0, 5).join(", ")})`);
  return { width: Math.max(1, Math.round((urx - llx) * PX)), height: Math.max(1, Math.round((ury - lly) * PX)), layers, skipped: [...skipped] };
}
