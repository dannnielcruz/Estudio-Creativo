// Antes de publicar: la firma del manifiesto debe validar con la clave fija que llevan las instalaciones.
import { readFileSync } from "node:fs";
import { verify } from "./src/update.mjs";

const file = process.argv[2];
const key = readFileSync(new URL("./clave-publica.txt", import.meta.url), "utf8");
if (!verify(key, readFileSync(`${file}.sig`, "utf8"), readFileSync(file))) {
  console.error("La llave de firma del release no corresponde a tools/copia/clave-publica.txt.");
  process.exit(1);
}
console.log("Firma correcta.");
