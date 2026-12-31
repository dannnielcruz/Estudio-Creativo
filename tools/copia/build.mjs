// Arma el paquete de copia para agentes (Linux x86_64). Deja dos cosas en la carpeta de salida:
//  - estudio-copia-linux-X.tar.gz + estudio-copia-latest.json: la actualización, que se publica firmada con las
//    versiones. Solo código propio y dependencias de licencia libre (ver AVISOS.txt); Node y Chromium no van dentro.
//  - estudio-copia-instalacion-X.tar.gz (+ .sha256): instalación inicial completa, con Node y Chromium, para
//    entregarla en privado una sola vez. Se omite con --solo-actualizacion.
// Uso: node tools/copia/build.mjs [--solo-actualizacion] [carpeta de salida]
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

if (process.platform !== "linux" || process.arch !== "x64") throw new Error("El paquete se arma en Linux x86_64.");
const root = fileURLToPath(new URL("../..", import.meta.url));
const here = join(root, "tools/copia");
const require = createRequire(join(here, "package.json"));
const run = (cmd, args, cwd = root) => execFileSync(cmd, args, { cwd, stdio: "inherit" });
const capture = (cmd, args) => execFileSync(cmd, args, { cwd: root, maxBuffer: 64 * 1024 * 1024 }).toString();
const json = (path) => JSON.parse(readFileSync(path, "utf8"));
const sha256 = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");

const updateOnly = process.argv.includes("--solo-actualizacion");
const version = process.env.ESTUDIO_COPY_VERSION || json(join(root, "apps/desktop/src-tauri/tauri.conf.json")).version;
const out = resolve(process.argv.slice(2).find((a) => !a.startsWith("--")) || join(here, "dist/paquete"));
const runtime = json(join(here, "runtime.json"));
const playwright = require(join(dirname(require.resolve("playwright-core/package.json")), "browsers.json"));
const expected = playwright.browsers.find((b) => b.name === "chromium-headless-shell").browserVersion;
if (expected !== runtime.chromium.version) throw new Error(`playwright-core espera Chromium ${expected}: actualiza runtime.json.`);

run("pnpm", ["exec", "vite", "build", "--config", "vite.copy.config.ts"], join(root, "apps/desktop"));
for (const crate of ["estudio-mcp", "estudio-voz"]) run("cargo", ["build", "--release", "--locked"], join(root, "apps", crate));

const name = `estudio-copia-linux-${version}`;
const stage = join(out, name);
rmSync(stage, { recursive: true, force: true });
for (const d of ["app/dist", "bin", "app/src"]) mkdirSync(join(stage, d), { recursive: true });
cpSync(join(here, "src"), join(stage, "app/src"), { recursive: true });
cpSync(join(here, "dist/page"), join(stage, "app/dist/page"), { recursive: true });
writeFileSync(join(stage, "app/dist/version.txt"), version + "\n");
for (const crate of ["estudio-mcp", "estudio-voz"]) cpSync(join(root, "apps", crate, "target/release", crate), join(stage, "bin", crate));
for (const doc of ["LEEME.md", "GUIA.md"]) cpSync(join(here, doc), join(stage, doc));

// Dependencias de producción, instaladas sueltas (sin los enlaces del espacio de trabajo).
const pkg = json(join(here, "package.json"));
const exact = Object.fromEntries(
  Object.keys(pkg.dependencies).map((d) => [d, json(join(here, "node_modules", d, "package.json")).version]),
);
writeFileSync(
  join(stage, "app/package.json"),
  JSON.stringify({ name: "estudio-copia", private: true, type: "module", dependencies: exact }, null, 2),
);
run("npm", ["install", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund"], join(stage, "app"));

writeFileSync(join(stage, "AVISOS.txt"), notices());

run("tar", ["-czf", `${name}.tar.gz`, "--owner=0", "--group=0", name], out);
const archive = join(out, `${name}.tar.gz`);
writeFileSync(
  join(out, "estudio-copia-latest.json"),
  JSON.stringify(
    { kind: "estudio-copia-linux", version, archive: { sha256: sha256(archive), size: statSync(archive).size }, runtime },
    null,
    2,
  ) + "\n",
);
console.log(`Actualización: ${archive}`);

if (!updateOnly) full();

/** Instalación inicial: lo mismo que deja el actualizador, con su entorno ya puesto. */
function full() {
  const top = `estudio-copia-instalacion-${version}`;
  const install = join(out, top);
  rmSync(install, { recursive: true, force: true });
  mkdirSync(join(install, "versiones"), { recursive: true });
  mkdirSync(join(install, "runtime"), { recursive: true });
  cpSync(stage, join(install, "versiones", version), { recursive: true, verbatimSymlinks: true });
  const dirs = {};
  for (const [kind, { version: v, url, sha256: sum }] of Object.entries(runtime)) {
    const file = join(out, url.split("/").pop());
    if (!existsSync(file)) run("curl", ["-sSfL", "-o", file, url]);
    if (sha256(file) !== sum) throw new Error(`La descarga de ${kind} no coincide con su huella.`);
    const tmp = join(out, `tmp-${kind}`);
    rmSync(tmp, { recursive: true, force: true });
    mkdirSync(tmp);
    if (file.endsWith(".zip")) run("unzip", ["-q", file, "-d", tmp]);
    else run("tar", ["-xzf", file, "-C", tmp]);
    dirs[kind] = `${kind}-${v}-${sum.slice(0, 8)}`;
    renameSync(join(tmp, readdirSync(tmp)[0]), join(install, "runtime", dirs[kind]));
    rmSync(tmp, { recursive: true });
  }
  symlinkSync(`../../runtime/${dirs.node}/bin/node`, join(install, "versiones", version, "node"));
  symlinkSync(`../../runtime/${dirs.chromium}`, join(install, "versiones", version, "chromium"));
  symlinkSync(`versiones/${version}`, join(install, "actual"));
  cpSync(join(here, "clave-publica.txt"), join(install, "clave-publica.txt"));
  for (const doc of ["LEEME.md", "GUIA.md"]) cpSync(join(here, doc), join(install, doc));
  cpSync(join(here, "estudio-copia"), join(install, "estudio-copia"));
  chmodSync(join(install, "estudio-copia"), 0o755);
  run("tar", ["-czf", `${top}.tar.gz`, "--owner=0", "--group=0", top], out);
  const sum = sha256(join(out, `${top}.tar.gz`));
  writeFileSync(join(out, `${top}.tar.gz.sha256`), `${sum}  ${top}.tar.gz\n`);
  console.log(`Instalación: ${join(out, `${top}.tar.gz`)}\nSHA-256 ${sum}`);
}

/** Licencias de todo lo que va dentro de la actualización: paquetes npm de la app y del servidor, y crates del puente. */
function notices() {
  const texts = (dir) =>
    readdirSync(dir)
      .filter((f) => /^(licen[cs]e|copying|notice|ofl)/i.test(f) && statSync(join(dir, f)).isFile())
      .map((f) => readFileSync(join(dir, f), "utf8").trim());
  const entries = new Map();
  const npm = JSON.parse(
    capture("pnpm", ["licenses", "list", "--prod", "--json", "--filter", "@estudio/desktop...", "--filter", "@estudio/copia..."]),
  );
  for (const list of Object.values(npm))
    for (const p of list) entries.set(p.name, { license: p.license, text: (p.paths ?? []).filter(existsSync).flatMap(texts) });
  for (const crate of ["estudio-mcp", "estudio-voz"]) {
    const manifest = `apps/${crate}/Cargo.toml`;
    const cargo = JSON.parse(
      capture("cargo", ["metadata", "--manifest-path", manifest, "--format-version", "1", "--filter-platform", "x86_64-unknown-linux-gnu"]),
    );
    for (const p of cargo.packages) {
      if (p.name === crate) continue;
      const dir = dirname(p.manifest_path);
      // whisper.cpp va dentro de whisper-rs-sys, con su propia licencia.
      const vendored = join(dir, "whisper.cpp");
      entries.set(`${p.name} (Rust)`, {
        license: p.license ?? "",
        text: [...texts(dir), ...(existsSync(vendored) ? texts(vendored) : [])],
      });
    }
  }
  const model = (name, license, ...files) => entries.set(name, { license, text: files.map((f) => readFileSync(f, "utf8").trim()) });
  model(
    "Modelo PP-MobileSeg (cielo y personas)",
    "Apache-2.0",
    "apps/desktop/public/models/README.md",
    "apps/desktop/public/models/LICENSE-pp-mobileseg.txt",
  );
  model("Modelos de MediaPipe (personas en video)", "Apache-2.0", "apps/desktop/src/segment/models/LICENCIAS.md");
  return (
    "Software de terceros incluido en este paquete.\n" +
    [...entries]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([n, { license, text }]) => `\n=== ${n}: ${license} ===\n${[...new Set(text)].join("\n\n")}\n`)
      .join("")
  );
}
