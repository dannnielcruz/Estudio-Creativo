// Actualización del paquete instalado (ADR 0080). Baja un manifiesto firmado del repositorio público de versiones,
// comprueba la firma con la clave fija de la instalación, descarga, verifica y solo entonces cambia `actual`.
// Cualquier fallo deja la versión que ya estaba. No toca la carpeta de copias ni la clave de firma del agente.
import { execFile } from "node:child_process";
import { createHash, createPublicKey, verify as verifySignature } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, readdir, readFile, readlink, rename, rm, stat, symlink, writeFile } from "node:fs/promises";
import { basename, join, relative } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

export const RELEASES = "https://github.com/dannnielcruz/estudio-creativo-releases/releases";
export const MANIFEST = "estudio-copia-latest.json";
const ORIGINS = ["https://nodejs.org/dist/", "https://storage.googleapis.com/chrome-for-testing-public/"];
const MB = 1024 * 1024;
const run = promisify(execFile);
const VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;

export function newer(a, b) {
  const [x, y] = [a, b].map((v) => v.split(".").map(Number));
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

/** Firma de `tauri signer` (minisign con prehash). `publicKey` y `signature` van en base64, como los da Tauri. */
export function verify(publicKey, signature, data) {
  const key = Buffer.from(Buffer.from(publicKey.trim(), "base64").toString().split("\n")[1] ?? "", "base64");
  const lines = Buffer.from(signature.trim(), "base64").toString().split("\n");
  const sig = Buffer.from(lines[1] ?? "", "base64");
  const global = Buffer.from(lines[3] ?? "", "base64");
  const comment = lines[2]?.replace(/^trusted comment: /, "");
  if (key.length !== 42 || sig.length !== 74 || global.length !== 64 || comment === undefined) return false;
  if (sig.subarray(0, 2).toString() !== "ED" || !sig.subarray(2, 10).equals(key.subarray(2, 10))) return false;
  const ed = createPublicKey({
    key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), key.subarray(10)]),
    format: "der",
    type: "spki",
  });
  return (
    verifySignature(null, createHash("blake2b512").update(data).digest(), ed, sig.subarray(10)) &&
    verifySignature(null, Buffer.concat([sig.subarray(10), Buffer.from(comment)]), ed, global)
  );
}

/** Sigue las redirecciones una a una para poder decir qué dominio falló (GitHub entrega los archivos desde otro). */
async function request(url) {
  const signal = AbortSignal.timeout(20 * 60_000);
  let at = new URL(url);
  for (let hop = 0; hop < 6; hop++) {
    const blocked = (why) => {
      const hint = why === 404 ? "Todavía no está publicado." : `Comprueba que este equipo tenga salida a ${at.hostname}.`;
      return new Error(`No se pudo descargar ${basename(at.pathname)} desde ${at.hostname} (${why}). ${hint}`);
    };
    let response;
    try {
      response = await fetch(at, { signal, redirect: "manual" });
    } catch (e) {
      throw blocked(e.cause?.code ?? e.cause?.message ?? e.message);
    }
    if (response.status >= 300 && response.status < 400 && response.headers.get("location")) {
      const next = new URL(response.headers.get("location"), at);
      if (at.protocol === "https:" && next.protocol !== "https:") throw blocked("redirige fuera de https");
      at = next;
      continue;
    }
    if (!response.ok) throw blocked(response.status);
    return response;
  }
  throw new Error(`Demasiadas redirecciones al descargar ${url}.`);
}

async function get(url, limit) {
  const response = await request(url);
  const parts = [];
  let size = 0;
  for await (const part of response.body) {
    if ((size += part.length) > limit) throw new Error(`${url} supera el tamaño permitido.`);
    parts.push(part);
  }
  return Buffer.concat(parts);
}

/** A disco, y solo vale si la huella coincide: una descarga cortada o cambiada se rechaza. */
async function download(url, path, sha256, limit) {
  const response = await request(url);
  const hash = createHash("sha256");
  let size = 0;
  const check = new Transform({
    transform(part, _, done) {
      if ((size += part.length) > limit) return done(new Error(`${url} supera el tamaño permitido.`));
      hash.update(part);
      done(null, part);
    },
  });
  try {
    await pipeline(Readable.fromWeb(response.body), check, createWriteStream(path));
  } catch (e) {
    throw new Error(`Se cortó la descarga de ${basename(path)} desde ${new URL(response.url).hostname}: ${e.message}`, { cause: e });
  }
  if (hash.digest("hex") !== sha256) throw new Error(`La huella de ${basename(path)} no coincide: descarga incompleta o alterada.`);
}

const exists = (path) =>
  stat(path).then(
    () => true,
    () => false,
  );

/** Node y Chromium vienen de sus sitios oficiales, fijados por huella en el manifiesto firmado. */
async function runtime(root, stage, name, { version, url, sha256 }, origins) {
  if (!VERSION.test(version) && !/^\d+(\.\d+){3}$/.test(version)) throw new Error("Versión de entorno no válida.");
  const dir = join(root, "runtime", `${name}-${version}-${String(sha256).slice(0, 8)}`);
  if (await exists(dir)) return dir;
  if (!origins.some((o) => url.startsWith(o))) throw new Error(`Origen no permitido: ${url}`);
  const file = join(stage, `${name}.descarga`);
  await download(url, file, sha256, 400 * MB);
  const out = join(stage, name);
  await mkdir(out, { recursive: true });
  if (url.endsWith(".zip")) await run("unzip", ["-q", file, "-d", out]);
  else await run("tar", ["-xzf", file, "-C", out, "--no-same-owner"]);
  const [inner] = await readdir(out);
  await mkdir(join(root, "runtime"), { recursive: true });
  await rename(join(out, inner), dir);
  return dir;
}

async function lock(path) {
  try {
    await mkdir(path);
  } catch {
    const age =
      Date.now() -
      (await stat(path).then(
        (s) => s.mtimeMs,
        () => Date.now(),
      ));
    if (age < 60 * 60_000) return false;
    await rm(path, { recursive: true, force: true });
    await mkdir(path);
  }
  return true;
}

/**
 * Deja instalada la última versión publicada. Devuelve `{ version, updated }`.
 * `base` y `origins` solo cambian en las pruebas; la firma se exige igual.
 */
export async function update({ root, base = RELEASES, origins = ORIGINS }) {
  const current = (await readFile(join(root, "actual/app/dist/version.txt"), "utf8")).trim();
  const publicKey = await readFile(join(root, "clave-publica.txt"), "utf8");
  const [body, signature] = await Promise.all([
    get(`${base}/latest/download/${MANIFEST}`, MB),
    get(`${base}/latest/download/${MANIFEST}.sig`, MB),
  ]);
  if (!verify(publicKey, signature.toString(), body)) throw new Error("La firma del manifiesto no es válida: no se actualiza.");
  const manifest = JSON.parse(body.toString());
  const { version, archive } = manifest;
  if (manifest.kind !== "estudio-copia-linux" || !VERSION.test(version)) throw new Error("El manifiesto no es de este paquete.");
  if (!newer(version, current)) {
    if (newer(current, version)) throw new Error(`Se ofrece la ${version}, más vieja que la instalada (${current}): se rechaza.`);
    return { version: current, updated: false };
  }

  const guard = join(root, ".actualizando");
  if (!(await lock(guard))) return { version: current, updated: false, busy: true };
  const stage = join(root, ".descarga");
  try {
    await rm(stage, { recursive: true, force: true });
    await mkdir(stage, { recursive: true });
    const name = `estudio-copia-linux-${version}.tar.gz`;
    await download(`${base}/download/v${version}/${name}`, join(stage, name), archive.sha256, 200 * MB);
    await run("tar", ["-xzf", join(stage, name), "-C", stage, "--no-same-owner"]);
    const next = join(stage, `estudio-copia-linux-${version}`);
    if ((await readFile(join(next, "app/dist/version.txt"), "utf8")).trim() !== version)
      throw new Error("El paquete no es de la versión anunciada.");

    const node = await runtime(root, stage, "node", manifest.runtime.node, origins);
    const chromium = await runtime(root, stage, "chromium", manifest.runtime.chromium, origins);
    const final = join(root, "versiones", version);
    await symlink(relative(final, join(node, "bin/node")), join(next, "node"));
    await symlink(relative(final, chromium), join(next, "chromium"));
    await rm(final, { recursive: true, force: true });
    await mkdir(join(root, "versiones"), { recursive: true });
    await rename(next, final);
    // Antes de usarla: que arranque lo básico.
    await run(join(final, "node"), ["--check", join(final, "app/src/server.mjs")]);
    await stat(join(final, "bin/estudio-mcp"));

    const previous = basename(await readlink(join(root, "actual")));
    const link = join(root, ".actual");
    await rm(link, { force: true });
    await symlink(join("versiones", version), link);
    await rename(link, join(root, "actual")); // cambio atómico
    await prune(root, [version, previous]);
    return { version, updated: true };
  } finally {
    await rm(stage, { recursive: true, force: true });
    await rm(guard, { recursive: true, force: true });
  }
}

/** Se conservan la nueva y la anterior, con el entorno que usan. */
async function prune(root, keep) {
  const used = new Set();
  for (const v of await readdir(join(root, "versiones"))) {
    if (!keep.includes(v)) {
      await rm(join(root, "versiones", v), { recursive: true, force: true });
      continue;
    }
    for (const link of ["node", "chromium"]) {
      const target = await readlink(join(root, "versiones", v, link)).catch(() => "");
      used.add(target.split("runtime/")[1]?.split("/")[0]);
    }
  }
  for (const r of await readdir(join(root, "runtime")).catch(() => []))
    if (!used.has(r)) await rm(join(root, "runtime", r), { recursive: true, force: true });
}

/** El último fallo, para que las herramientas lo digan; se borra cuando vuelve a ir bien. */
export const FAILURE = "actualizacion.error";

export async function attempt(options) {
  const note = join(options.root, FAILURE);
  try {
    const result = await update(options);
    await rm(note, { force: true });
    return result;
  } catch (e) {
    await writeFile(note, e.message + "\n").catch(() => {});
    throw e;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = process.argv[2];
  try {
    const result = await attempt({ root });
    console.log(new Date().toISOString(), result.updated ? `Instalada la ${result.version}.` : `Sin cambios (${result.version}).`);
  } catch (e) {
    console.log(new Date().toISOString(), `No se actualizó: ${e.message}`);
    process.exitCode = 1;
  }
}
