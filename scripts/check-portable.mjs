/**
 * Lo que en Linux pasa y en Mac o Windows rompe la publicación:
 * nombres que solo cambian en mayúsculas, módulos que se confunden entre sí y saltos de línea CRLF.
 */
import { execFileSync } from "node:child_process";

const git = (args, input) => execFileSync("git", args, { encoding: "utf8", input, maxBuffer: 64 * 1024 * 1024 });
const files = git(["ls-files", "-z"]).split("\0").filter(Boolean);
const problems = [];

// 1. Archivos o carpetas que un disco sin distinción de mayúsculas tomaría por el mismo.
const seen = new Map();
for (const file of files) {
  const parts = file.split("/");
  for (let i = 1; i <= parts.length; i++) {
    const path = parts.slice(0, i).join("/");
    const other = seen.get(path.toLowerCase());
    if (other && other !== path) problems.push(`Solo cambian en mayúsculas: ${other} y ${path}`);
    else seen.set(path.toLowerCase(), path);
  }
}

// 2. Módulos que un `import "./nombre"` confundiría (Licenses.tsx y licenses.ts).
const modules = new Map();
for (const file of files.filter((f) => /\.([cm]?[jt]s|[jt]sx)$/.test(f) && !f.endsWith(".d.ts"))) {
  const key = file.replace(/\.[^./]+$/, "").toLowerCase();
  if (modules.has(key)) problems.push(`Un mismo import sirve para dos archivos: ${modules.get(key)} y ${file}`);
  else modules.set(key, file);
}

// 3. Saltos de línea: todo texto se descarga con LF también en Windows (.gitattributes).
for (const line of git(["ls-files", "--eol"]).split("\n")) {
  if (/^i\/(crlf|mixed)/.test(line)) problems.push(`Guardado con CRLF: ${line.split("\t")[1]}`);
}
const attrs = git(["check-attr", "-z", "--stdin", "eol"], files.join("\0")).split("\0");
const binary = new Set(
  git(["ls-files", "--eol"])
    .split("\n")
    .filter((l) => l.startsWith("i/-text"))
    .map((l) => l.split("\t")[1]),
);
for (let i = 0; i + 2 < attrs.length; i += 3) {
  if (attrs[i + 2] !== "lf" && !binary.has(attrs[i])) problems.push(`Sin eol=lf en .gitattributes: ${attrs[i]}`);
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`Portabilidad: ${files.length} archivos sin choques de nombres ni CRLF.`);
