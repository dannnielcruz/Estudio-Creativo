import { zipSync, type Zippable } from "fflate";

const COMPRESSED = /\.(png|jpe?g|webp|icns|ico|zip)$/i;
/** Empaqueta archivos en un .zip (las imágenes ya comprimidas se guardan tal cual). Rutas con `/`, sin `..`. */
export function zipFiles(files: { path: string; data: Uint8Array | string }[]): Uint8Array {
  const z: Zippable = {};
  for (const f of files) {
    const path = f.path.replace(/\\/g, "/").split("/").filter((p) => p && p !== "." && p !== "..").join("/");
    if (!path) continue;
    const data = typeof f.data === "string" ? new TextEncoder().encode(f.data) : f.data;
    z[path] = [data, { level: COMPRESSED.test(path) ? 0 : 6 }];
  }
  return zipSync(z);
}
