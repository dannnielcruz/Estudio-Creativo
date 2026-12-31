// Subtítulos en la copia: el mismo motor que la app (bin/estudio-voz). El modelo se baja una vez, de la misma
// dirección y con la misma huella que usa la app; el audio no sale del equipo.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

const BASE_URL = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/";
/** Los mismos de apps/desktop/src-tauri/src/speech.rs (una prueba lo comprueba). */
export const MODELS = [
  {
    id: "base",
    file: "ggml-base-q5_1.bin",
    bytes: 59707625,
    sha256: "422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898",
  },
  {
    id: "small",
    file: "ggml-small-q5_1.bin",
    bytes: 190085487,
    sha256: "ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb",
  },
];

const hash = async (path) => {
  const sum = createHash("sha256");
  for await (const chunk of createReadStream(path)) sum.update(chunk);
  return sum.digest("hex");
};

async function modelFile(dir, model, download) {
  const path = join(dir, model.file);
  if (existsSync(path) && (await hash(path)) === model.sha256) return path;
  const manual = `Si aquí no hay red, pon ${model.file} en ${dir}.`;
  let data;
  try {
    const response = await download(BASE_URL + model.file);
    if (!response.ok) throw new Error(`respuesta ${response.status}`);
    data = Buffer.from(await response.arrayBuffer());
  } catch (e) {
    throw new Error(
      `No se pudo descargar el modelo de voz (hacen falta huggingface.co y sus servidores de descarga): ${e.cause?.message ?? e.message}. ${manual}`,
      { cause: e },
    );
  }
  if (data.length !== model.bytes || createHash("sha256").update(data).digest("hex") !== model.sha256)
    throw new Error(`El modelo de voz llegó incompleto o alterado. ${manual}`);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const part = `${path}.parte`;
  await rm(part, { force: true });
  await writeFile(part, data, { flag: "wx", mode: 0o600 });
  await rename(part, path);
  return path;
}

/** Devuelve el JSON del motor: `{ words, language }`. */
export async function transcribe({ binary, dir, model, language, audio, download = fetch }) {
  const chosen = MODELS.find((m) => m.id === model);
  if (!chosen) throw new Error("En la copia hay los modelos de voz base y small.");
  if (!/^[a-z]{2}$|^auto$/.test(language)) throw new Error("Idioma no válido.");
  const path = await modelFile(dir, chosen, download);
  return new Promise((done, fail) => {
    const child = spawn(binary, [path, language], { stdio: ["pipe", "pipe", "pipe"], env: {}, timeout: 10 * 60_000 });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err = (err + d).slice(-500)));
    child.on("error", (e) => fail(new Error(`El motor de voz no arrancó: ${e.message}`)));
    child.on("close", (code) =>
      code === 0 ? done(out) : fail(new Error(`El motor de voz falló: ${err.trim().split("\n").at(-1) || `código ${code}`}`)),
    );
    child.stdin.on("error", () => {});
    child.stdin.end(audio);
  });
}
