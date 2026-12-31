// De una versión a la siguiente, con un repositorio de versiones de mentira: firma buena, firma mala, descarga cortada,
// versión más vieja. La clave de estas pruebas se crea aquí, con el mismo formato que `tauri signer`.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { attempt, newer, update, verify } from "../src/update.mjs";

const skip = process.platform !== "linux" && "el paquete es para Linux";
const b64 = (s) => Buffer.from(s).toString("base64");
const sha = (data) => createHash("sha256").update(data).digest("hex");

function signer() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const id = Buffer.from("0102030405060708", "hex");
  const raw = publicKey.export({ format: "der", type: "spki" }).subarray(-32);
  const key = b64(`untrusted comment: minisign public key\n${Buffer.concat([Buffer.from("Ed"), id, raw]).toString("base64")}\n`);
  const signature = (data) => {
    const sig = sign(null, createHash("blake2b512").update(data).digest(), privateKey);
    const comment = "timestamp:1";
    const global = sign(null, Buffer.concat([sig, Buffer.from(comment)]), privateKey);
    return b64(
      `untrusted comment: x\n${Buffer.concat([Buffer.from("ED"), id, sig]).toString("base64")}\ntrusted comment: ${comment}\n${global.toString("base64")}\n`,
    );
  };
  return { key, signature };
}

const ours = signer();
const files = new Map();
let server, base, work;

before(async () => {
  work = mkdtempSync(join(tmpdir(), "copia-"));
  server = createServer((request, response) => {
    const file = files.get(request.url);
    if (file?.to) return response.writeHead(302, { location: file.to }).end();
    if (!file) return response.writeHead(404).end();
    if (file.cut) {
      response.writeHead(200, { "content-length": file.body.length });
      response.write(file.body.subarray(0, file.body.length >> 1));
      return setTimeout(() => response.destroy(), 20);
    }
    response.end(file.body);
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server?.closeAllConnections();
  server?.close();
  if (work) rmSync(work, { recursive: true, force: true });
});

function tarball(top, content) {
  const dir = mkdtempSync(join(work, "t-"));
  for (const [path, body] of Object.entries(content)) {
    mkdirSync(join(dir, top, path, ".."), { recursive: true });
    writeFileSync(join(dir, top, path), body);
    chmodSync(join(dir, top, path), 0o755);
  }
  execFileSync("tar", ["-czf", "a.tar.gz", top], { cwd: dir });
  return readFileSync(join(dir, "a.tar.gz"));
}

const app = (version) => ({
  "app/dist/version.txt": `${version}\n`,
  "app/src/server.mjs": "export {};\n",
  "bin/estudio-mcp": "#!/bin/sh\n",
});
const nodeTar = () => tarball("node-x", { "bin/node": `#!/bin/sh\nexec "${process.execPath}" "$@"\n` });

/** Publica una versión en el repositorio de mentira. */
function publish(version, { by = ours, cut = false, tamper = false } = {}) {
  const archive = tarball(`estudio-copia-linux-${version}`, app(version));
  const node = nodeTar();
  const chromium = tarball("chrome", { "chrome-headless-shell": "" });
  const runtime = {
    node: { version: "22.0.0", url: `${base}/node.tar.gz`, sha256: sha(node) },
    chromium: { version: "1.0.0.0", url: `${base}/chromium.tar.gz`, sha256: sha(chromium) },
  };
  let body = Buffer.from(JSON.stringify({ kind: "estudio-copia-linux", version, archive: { sha256: sha(archive) }, runtime }));
  const signature = by.signature(body);
  if (tamper) body = Buffer.concat([body, Buffer.from(" ")]);
  files.set("/latest/download/estudio-copia-latest.json", { body });
  files.set("/latest/download/estudio-copia-latest.json.sig", { body: Buffer.from(signature) });
  files.set(`/download/v${version}/estudio-copia-linux-${version}.tar.gz`, { body: archive, cut });
  files.set("/node.tar.gz", { body: node });
  files.set("/chromium.tar.gz", { body: chromium });
}

function install(version) {
  const root = mkdtempSync(join(work, "i-"));
  for (const [path, body] of Object.entries(app(version))) {
    mkdirSync(join(root, "versiones", version, path, ".."), { recursive: true });
    writeFileSync(join(root, "versiones", version, path), body);
  }
  symlinkSync(`versiones/${version}`, join(root, "actual"));
  writeFileSync(join(root, "clave-publica.txt"), ours.key);
  return root;
}

const run = (root) => update({ root, base, origins: [`${base}/`] });
const installed = (root) => readFileSync(join(root, "actual/app/dist/version.txt"), "utf8").trim();

test("compara versiones por número", () => {
  assert.equal(newer("0.1.10", "0.1.9"), true);
  assert.equal(newer("0.1.9", "0.1.10"), false);
  assert.equal(newer("1.0.0", "1.0.0"), false);
});

test("pasa a la siguiente, conserva la anterior y lo demás", { skip }, async () => {
  const root = install("0.1.11");
  writeFileSync(join(root, "nota-del-agente"), "se queda");
  publish("0.1.12");
  assert.deepEqual(await run(root), { version: "0.1.12", updated: true });
  assert.equal(installed(root), "0.1.12");
  assert.equal(readlinkSync(join(root, "actual")), "versiones/0.1.12");
  assert.deepEqual(readdirSync(join(root, "versiones")).sort(), ["0.1.11", "0.1.12"]);
  assert.equal(readFileSync(join(root, "nota-del-agente"), "utf8"), "se queda");
  assert.deepEqual(await run(root), { version: "0.1.12", updated: false });
});

for (const [name, options, error] of [
  ["firma de otra clave", { by: signer() }, /firma/],
  ["manifiesto alterado", { tamper: true }, /firma/],
  ["descarga cortada", { cut: true }, /./],
]) {
  test(`${name}: se queda la versión anterior`, { skip }, async () => {
    const root = install("0.1.11");
    publish("0.1.12", options);
    await assert.rejects(run(root), error);
    assert.equal(installed(root), "0.1.11");
    assert.deepEqual(readdirSync(join(root, "versiones")), ["0.1.11"]);
    // Y la siguiente vez, ya bien publicada, sí entra.
    publish("0.1.12");
    assert.equal((await run(root)).updated, true);
  });
}

test("si un dominio está bloqueado, dice cuál y se queda la anterior", { skip }, async () => {
  const root = install("0.1.11");
  publish("0.1.12");
  // Como GitHub: la descarga redirige a otro dominio, y ese no responde (.invalid no existe nunca).
  files.set("/download/v0.1.12/estudio-copia-linux-0.1.12.tar.gz", { to: "http://archivos.invalid/x.tar.gz" });
  await assert.rejects(attempt({ root, base, origins: [`${base}/`] }), /salida a archivos\.invalid/);
  assert.equal(installed(root), "0.1.11");
  assert.match(readFileSync(join(root, "actualizacion.error"), "utf8"), /archivos\.invalid/);
  publish("0.1.12");
  assert.equal((await attempt({ root, base, origins: [`${base}/`] })).updated, true);
  assert.throws(() => readFileSync(join(root, "actualizacion.error")));
});

test("no vuelve a una versión más vieja", { skip }, async () => {
  const root = install("0.1.11");
  publish("0.1.10");
  await assert.rejects(run(root), /más vieja/);
  assert.equal(installed(root), "0.1.11");
});

test("la clave fija del repositorio tiene el formato esperado", () => {
  const key = readFileSync(new URL("../clave-publica.txt", import.meta.url), "utf8");
  assert.match(Buffer.from(key.trim(), "base64").toString(), /^untrusted comment: minisign public key/);
  assert.equal(verify(key, ours.signature(Buffer.from("x")), Buffer.from("x")), false);
});
