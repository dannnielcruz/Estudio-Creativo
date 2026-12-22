#!/usr/bin/env node
// Usa el servidor sin registrarlo en Claude: node src/client.mjs <carpeta> <pasos.json> [dir-capturas]
// pasos.json = [["herramienta", {args}], …]. En args, "@n.ruta.de.campo" toma un valor del resultado del paso n (desde 0).
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const [folder, stepsFile, shots] = process.argv.slice(2);
if (!folder || !stepsFile) {
  console.error("Uso: node client.mjs <carpeta> <pasos.json> [dir-capturas]");
  process.exit(1);
}

const client = new Client({ name: "estudio-cli", version: "0.1.0" });
await client.connect(
  new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL("server.mjs", import.meta.url)), "--carpeta", folder],
    env: process.env,
    stderr: "inherit",
  }),
);

const results = [];
const fill = (v) => {
  if (typeof v === "string" && /^@\d+\./.test(v)) {
    const [n, ...path] = v.slice(1).split(".");
    return path.reduce((o, k) => o?.[k], results[+n]);
  }
  if (Array.isArray(v)) return v.map(fill);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x)]));
  return v;
};

let failed = false;
for (const [i, [name, args]] of JSON.parse(readFileSync(stepsFile, "utf8")).entries()) {
  const r = await client.callTool({ name, arguments: fill(args ?? {}) }, undefined, { timeout: 900_000 });
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  try {
    results.push(JSON.parse(text));
  } catch {
    results.push({ error: text });
  }
  console.log(`[${i}] ${name}${r.isError ? " ERROR" : ""}: ${text.slice(0, 500)}`);
  const img = r.content.find((c) => c.type === "image");
  if (img && shots) {
    mkdirSync(shots, { recursive: true });
    writeFileSync(`${shots}/${i}-${name}.png`, Buffer.from(img.data, "base64"));
  }
  if (r.isError) {
    failed = true;
    break;
  }
}
await client.close();
process.exit(failed ? 1 : 0);
