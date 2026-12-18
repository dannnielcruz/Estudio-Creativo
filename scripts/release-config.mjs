// Genera apps/desktop/src-tauri/tauri.release.conf.json con lo que dependa de secretos del
// repositorio. Sin secretos genera una configuración vacía (compilación sin firmar).
// Nunca inventa credenciales: cada bloque se activa solo si su variable existe.
import { writeFileSync, appendFileSync } from "node:fs";

const env = process.env;
const conf = {};
const out = { updater: "false", windows_signing: "false" };
const repo = env.GITHUB_REPOSITORY || "dannnielcruz/estudio-creativo";

if (env.TAURI_UPDATER_PUBKEY) {
  conf.plugins = {
    updater: { pubkey: env.TAURI_UPDATER_PUBKEY, endpoints: [`https://github.com/${repo}/releases/latest/download/latest.json`] },
  };
  conf.bundle = { ...conf.bundle, createUpdaterArtifacts: true };
  out.updater = env.TAURI_SIGNING_PRIVATE_KEY ? "true" : "false";
  if (!env.TAURI_SIGNING_PRIVATE_KEY)
    console.warn("Hay clave pública del actualizador pero falta TAURI_SIGNING_PRIVATE_KEY: se omite el actualizador.");
}
if (out.updater === "false") {
  delete conf.plugins;
  if (conf.bundle) delete conf.bundle.createUpdaterArtifacts;
}

// Mac: con identidad real sustituye la firma ad-hoc ("-") del tauri.conf.json.
if (env.APPLE_SIGNING_IDENTITY && env.APPLE_CERTIFICATE)
  conf.bundle = { ...conf.bundle, macOS: { signingIdentity: env.APPLE_SIGNING_IDENTITY } };

// Firma de Windows con Azure Trusted Signing (cuenta + perfil de certificado + app registrada).
const az = [
  "AZURE_CLIENT_ID",
  "AZURE_CLIENT_SECRET",
  "AZURE_TENANT_ID",
  "AZURE_SIGNING_ENDPOINT",
  "AZURE_SIGNING_ACCOUNT",
  "AZURE_SIGNING_PROFILE",
];
if (az.every((k) => env[k])) {
  conf.bundle = {
    ...conf.bundle,
    windows: {
      signCommand: `trusted-signing-cli -e ${env.AZURE_SIGNING_ENDPOINT} -a ${env.AZURE_SIGNING_ACCOUNT} -c ${env.AZURE_SIGNING_PROFILE} -d "Estudio Creativo" %1`,
    },
  };
  out.windows_signing = "true";
}

writeFileSync(new URL("../apps/desktop/src-tauri/tauri.release.conf.json", import.meta.url), JSON.stringify(conf, null, 2) + "\n");
console.log("Config de publicación:", JSON.stringify(Object.keys(conf)), out);
if (env.GITHUB_OUTPUT) for (const [k, v] of Object.entries(out)) appendFileSync(env.GITHUB_OUTPUT, `${k}=${v}\n`);
