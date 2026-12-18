// Falla si la configuración de Tauri vuelve a aflojarse: CSP nula/insegura o alcance amplio de archivos.
import { readFileSync } from "node:fs";
const root = new URL("../apps/desktop/src-tauri/", import.meta.url);
const conf = JSON.parse(readFileSync(new URL("tauri.conf.json", root), "utf8"));
const cap = JSON.parse(readFileSync(new URL("capabilities/default.json", root), "utf8"));
const errors = [];
const csp = conf.app?.security?.csp;
if (typeof csp !== "string" || !csp) errors.push("app.security.csp debe ser una cadena (no null).");
else {
  if (/(^|;)\s*script-src[^;]*'unsafe-(inline|eval)'/.test(csp))
    errors.push("script-src no puede permitir unsafe-inline/unsafe-eval en producción.");
  if (/\*/.test(csp.replace(/\bdata:|blob:/g, ""))) errors.push("La CSP no debe usar comodines.");
  for (const d of ["default-src", "object-src", "base-uri", "frame-ancestors"])
    if (!csp.includes(d)) errors.push(`Falta la directiva ${d}.`);
}
for (const p of cap.permissions) {
  const id = typeof p === "string" ? p : p.identifier;
  if (id === "fs:scope" || /^fs:(allow|scope)-.*(home|recursive)/.test(id)) errors.push(`Permiso de archivos demasiado amplio: ${id}`);
  if (/^fs:default$|^fs:allow-(remove|rename|copy|mkdir|exists|stat|read-dir)/.test(id)) errors.push(`Permiso de fs no necesario: ${id}`);
}
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("Configuración de seguridad de Tauri OK");
