import { execFileSync } from "node:child_process";
import { chmodSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { TestInfo } from "@playwright/test";

export const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));
// El SDK es una dependencia del paquete de copia, no de la raíz.
const sdk = createRequire(path("../tools/copia/package.json"));
const load = (id: string) => import(pathToFileURL(sdk.resolve(id)).href);

/** WAV mono de 16 bits: tramos de `seconds` con tono (1) o silencio (0). */
export function tone(parts: number[], seconds: number): Buffer {
  const rate = 8000,
    n = parts.length * seconds * rate,
    out = Buffer.alloc(44 + n * 2);
  out.write("RIFF", 0);
  out.writeUInt32LE(36 + n * 2, 4);
  out.write("WAVEfmt ", 8);
  [16, 1, 1].forEach((v, i) => (i ? out.writeUInt16LE(v, 18 + i * 2) : out.writeUInt32LE(v, 16)));
  out.writeUInt32LE(rate, 24);
  out.writeUInt32LE(rate * 2, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write("data", 36);
  out.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++)
    if (parts[Math.floor(i / (seconds * rate))]) out.writeInt16LE(Math.round(Math.sin(i / 3) * 12000), 44 + i * 2);
  return out;
}

/** La máquina del agente: la página sin interfaz y el servidor del paquete, con una clave fija en lugar del puente. */
export async function connect(info: TestInfo, folder: string) {
  const dist = info.outputPath("dist");
  execFileSync("pnpm", ["exec", "vite", "build", "--config", "vite.copy.config.ts", "--outDir", join(dist, "page")], {
    cwd: path("../apps/desktop"),
  });
  writeFileSync(join(dist, "version.txt"), "0.0.0\n");
  const bridge = info.outputPath("puente");
  writeFileSync(bridge, `#!/bin/sh\necho ${"07".repeat(32)}\n`);
  chmodSync(bridge, 0o755);
  const { Client } = await load("@modelcontextprotocol/sdk/client/index.js");
  const { StdioClientTransport } = await load("@modelcontextprotocol/sdk/client/stdio.js");
  const client = new Client({ name: "e2e", version: "1.0.0" });
  // Con ESTUDIO_COPY_PACKAGE (carpeta de un paquete ya armado) se prueba el paquete tal cual, sin nada del repositorio.
  const packaged = process.env.ESTUDIO_COPY_PACKAGE;
  const server = packaged
    ? {
        command: join(packaged, "estudio-copia"),
        args: ["--folder", folder],
        env: { HOME: process.env.HOME ?? "/tmp", PATH: "/usr/bin:/bin" },
      }
    : null;
  await client.connect(
    new StdioClientTransport(
      server ?? {
        command: process.execPath,
        args: [path("../tools/copia/src/server.mjs"), "--folder", folder],
        env: {
          ...(process.env as Record<string, string>),
          ESTUDIO_COPY_PAGE: join(dist, "page"),
          ESTUDIO_MCP_BIN: bridge,
          ESTUDIO_CHROMIUM: process.env.PW_CHROMIUM ?? "",
        },
      },
    ),
  );
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result = await client.callTool({ name, arguments: args }, undefined, { timeout: 90_000 });
    const content = result.content as any[];
    return { error: !!result.isError, content, json: JSON.parse(content.find((c) => c.type === "text").text) };
  };

  return { client, call };
}
