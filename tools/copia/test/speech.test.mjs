import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MODELS, transcribe } from "../src/speech.mjs";

const rust = readFileSync(new URL("../../../apps/desktop/src-tauri/src/speech.rs", import.meta.url), "utf8");

test("los modelos de voz son los mismos que usa la app", () => {
  for (const m of MODELS) {
    const line = rust.split("\n").find((l) => l.includes(`id: "${m.id}"`));
    assert.ok(line?.includes(`"${m.file}"`) && line.includes(m.sha256), m.id);
    assert.equal(Number(/bytes: ([\d_]+)/.exec(line)[1].replaceAll("_", "")), m.bytes);
  }
});

test("un modelo alterado o sin red no se usa y el aviso dice qué hacer", async () => {
  const dir = mkdtempSync(join(tmpdir(), "voz-"));
  const ask = (download) => transcribe({ binary: "/no-existe", dir, model: "base", language: "es", audio: Buffer.alloc(4), download });
  await assert.rejects(
    ask(async () => new Response("otra cosa")),
    /incompleto o alterado.*ggml-base/s,
  );
  await assert.rejects(
    ask(async () => {
      throw new Error("bloqueado");
    }),
    /huggingface\.co.*bloqueado/s,
  );
});
