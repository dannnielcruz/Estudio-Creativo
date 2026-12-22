// Firmas de las funciones de @estudio/document, leídas del código para no mantener una lista aparte.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, relative } from "node:path";

const src = fileURLToPath(new URL("../../../packages/document/src/", import.meta.url));

const files = (dir) =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return files(p);
    return n.endsWith(".ts") && !n.endsWith(".test.ts") ? [p] : [];
  });

export function signatures(area) {
  const out = [];
  for (const f of files(src)) {
    const mod = relative(src, f).replace(/\.ts$/, "");
    for (const line of readFileSync(f, "utf8").split("\n")) {
      const m = /^export (?:async )?function (\w+.*)$/.exec(line) ?? /^export const (\w+ = \(.*?=>)/.exec(line);
      if (m) out.push({ mod, sig: m[1].replace(/\s*(\{|=>)\s*[^{}]*$/, "").trim() });
    }
  }
  const q = area.toLowerCase();
  return out
    .filter((s) => s.mod.toLowerCase() === q || s.mod.toLowerCase().startsWith(`${q}/`) || s.sig.toLowerCase().includes(q))
    .map((s) => `${s.mod}: ${s.sig}`);
}

export const modules = () =>
  files(src)
    .map((f) => relative(src, f).replace(/\.ts$/, ""))
    .filter((m) => !m.startsWith("project/"));
