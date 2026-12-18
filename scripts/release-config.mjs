// Genera apps/desktop/src-tauri/tauri.release.conf.json con lo que dependa de secretos del
// repositorio. Sin secretos genera una configuración vacía (compilación sin firmar).
// Nunca inventa credenciales: cada bloque se activa solo si su variable existe.
import { writeFileSync, appendFileSync } from "node:fs";

const env = process.env;
const conf = {};
const out = { updater: "false", windows_signing: "false" };
// El actualizador consulta un repositorio PÚBLICO solo de releases (RELEASES_REPO = "dueño/nombre"),
// así el repositorio del código puede seguir privado. La app no lleva ningún token.
const releasesRepo = env.RELEASES_REPO || "";
if (env.RELEASES_REPO && !/^[\w.-]+\/[\w.-]+$/.test(releasesRepo)) throw new Error("RELEASES_REPO debe tener la forma dueño/nombre");
const [relOwner = "", relName = ""] = releasesRepo.split("/");

if (env.TAURI_UPDATER_PUBKEY && env.TAURI_SIGNING_PRIVATE_KEY && releasesRepo) {
  conf.plugins = {
    updater: { pubkey: env.TAURI_UPDATER_PUBKEY, endpoints: [`https://github.com/${releasesRepo}/releases/latest/download/latest.json`] },
  };
  conf.bundle = { ...conf.bundle, createUpdaterArtifacts: true };
  out.updater = "true";
} else if (env.TAURI_UPDATER_PUBKEY || env.TAURI_SIGNING_PRIVATE_KEY || releasesRepo) {
  console.warn("Actualizador omitido: hacen falta TAURI_UPDATER_PUBKEY, TAURI_SIGNING_PRIVATE_KEY y la variable RELEASES_REPO.");
}
out.release_owner = relOwner;
out.release_repo = relName;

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
