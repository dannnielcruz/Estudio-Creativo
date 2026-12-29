// Compila el puente estudio-mcp (apps/estudio-mcp) y lo añade al instalador de escritorio: lo deja donde Tauri
// espera un programa acompañante y lo declara en tauri.release.conf.json (generado antes por release-config.mjs).
// Uso: node scripts/build-mcp-bridge.mjs [triple de Rust]   (sin argumento: el de este equipo)
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const bridge = join(root, "apps/estudio-mcp");
const tauri = join(root, "apps/desktop/src-tauri");
const host = /^host: (.+)$/m.exec(execFileSync("rustc", ["-vV"], { encoding: "utf8" }))[1];
const target = process.argv[2] || host;
const exe = target.includes("windows") ? ".exe" : "";

execFileSync("cargo", ["build", "--release", "--locked", "--target", target], { cwd: bridge, stdio: "inherit" });
mkdirSync(join(tauri, "binaries"), { recursive: true });
copyFileSync(join(bridge, "target", target, "release", `estudio-mcp${exe}`), join(tauri, "binaries", `estudio-mcp-${target}${exe}`));

const path = join(tauri, "tauri.release.conf.json");
const conf = JSON.parse(readFileSync(path, "utf8"));
conf.bundle = { ...conf.bundle, externalBin: ["binaries/estudio-mcp"] };
if (exe) conf.bundle.windows = { ...conf.bundle.windows, nsis: { installerHooks: "windows/hooks.nsh" } };
writeFileSync(path, JSON.stringify(conf, null, 2) + "\n");
console.log(`Puente MCP incluido para ${target}`);
