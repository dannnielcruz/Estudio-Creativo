// Arma `estudio-copia-linux` (x86_64): servidor, página compilada, Chromium de versión fija, Node y el puente, en un
// .tar.gz con su SHA-256. Se entrega en privado: no se publica junto a los instaladores.
// Uso: node tools/copia/build.mjs [carpeta de salida]   (necesita Linux x86_64, cargo y el Chromium de Playwright)
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

if (process.platform !== "linux" || process.arch !== "x64") throw new Error("El paquete se arma en Linux x86_64.");
const root = fileURLToPath(new URL("../..", import.meta.url));
const here = join(root, "tools/copia");
const require = createRequire(join(here, "package.json"));
const run = (cmd, args, cwd = root) => execFileSync(cmd, args, { cwd, stdio: "inherit" });
const version = JSON.parse(readFileSync(join(root, "apps/desktop/src-tauri/tauri.conf.json"), "utf8")).version;

run("pnpm", ["--filter", "estudio-creativo-desktop...", "exec", "true"]);
run("pnpm", ["exec", "vite", "build", "--config", "vite.copy.config.ts"], join(root, "apps/desktop"));
run("cargo", ["build", "--release", "--locked"], join(root, "apps/estudio-mcp"));

// ESTUDIO_COPY_REV distingue un paquete rearmado de la misma versión de la app.
const rev = process.env.ESTUDIO_COPY_REV;
const name = `estudio-copia-linux-${version}${rev ? `-${rev}` : ""}`;
const out = resolve(process.argv[2] || join(here, "dist/paquete"));
const stage = join(out, name);
rmSync(stage, { recursive: true, force: true });
for (const d of ["app/dist", "bin", "app/src"]) mkdirSync(join(stage, d), { recursive: true });

cpSync(join(here, "src"), join(stage, "app/src"), { recursive: true });
cpSync(join(here, "dist/page"), join(stage, "app/dist/page"), { recursive: true });
writeFileSync(join(stage, "app/dist/version.txt"), version + "\n");
cpSync(join(root, "apps/estudio-mcp/target/release/estudio-mcp"), join(stage, "bin/estudio-mcp"));
cpSync(process.execPath, join(stage, "bin/node"), { dereference: true });

// Dependencias de producción, instaladas sueltas (sin los enlaces del espacio de trabajo).
const pkg = JSON.parse(readFileSync(join(here, "package.json"), "utf8"));
const exact = Object.fromEntries(
  Object.keys(pkg.dependencies).map((d) => [d, require(join(here, "node_modules", d, "package.json")).version]),
);
writeFileSync(
  join(stage, "app/package.json"),
  JSON.stringify({ name: "estudio-copia", private: true, type: "module", dependencies: exact }, null, 2),
);
run("npm", ["install", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund"], join(stage, "app"));

// Chromium oficial (Chrome Headless Shell) de la versión que espera playwright-core, comprobado por su huella.
const CHROMIUM = { version: "153.0.8010.12", sha256: "a9da028861a0cf789ff25c2fed45f5f1aaf969ed9247835b6a7821a4f7af9d1d" };
const expected = require(join(dirname(require.resolve("playwright-core/package.json")), "browsers.json")).browsers.find(
  (b) => b.name === "chromium-headless-shell",
).browserVersion;
if (expected !== CHROMIUM.version) throw new Error(`playwright-core espera Chromium ${expected}: actualiza versión y huella en build.mjs.`);
const zip = join(out, `chromium-${CHROMIUM.version}.zip`);
if (!existsSync(zip)) {
  run("curl", [
    "-sSf",
    "-o",
    zip,
    `https://storage.googleapis.com/chrome-for-testing-public/${CHROMIUM.version}/linux64/chrome-headless-shell-linux64.zip`,
  ]);
}
if (createHash("sha256").update(readFileSync(zip)).digest("hex") !== CHROMIUM.sha256)
  throw new Error("La descarga de Chromium no coincide con su huella.");
run("unzip", ["-q", zip, "-d", stage]);
renameSync(join(stage, "chrome-headless-shell-linux64"), join(stage, "chromium"));

writeFileSync(
  join(stage, "estudio-copia"),
  `#!/bin/sh
# Servidor MCP por stdio. Uso: estudio-copia --folder <carpeta con las copias .estudio>
here=$(dirname "$(readlink -f "$0")")
unset DEBUG # los registros de depuración del navegador incluirían la clave de firma
export ESTUDIO_MCP_BIN="$here/bin/estudio-mcp" ESTUDIO_CHROMIUM="$here/chromium/chrome-headless-shell"
exec "$here/bin/node" "$here/app/src/server.mjs" "$@"
`,
);
chmodSync(join(stage, "estudio-copia"), 0o755);

cpSync(join(here, "LEEME.md"), join(stage, "LEEME.md"));

const archive = `${name}.tar.gz`;
run("tar", ["-czf", archive, name], out);
const sum = createHash("sha256")
  .update(readFileSync(join(out, archive)))
  .digest("hex");
writeFileSync(join(out, `${archive}.sha256`), `${sum}  ${archive}\n`);
console.log(`${join(out, archive)}\nSHA-256 ${sum}`);
