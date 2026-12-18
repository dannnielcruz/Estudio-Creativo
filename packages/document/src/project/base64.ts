/** Conversión de bytes ↔ base64 / data URL sin depender de Node ni del navegador. */
export function bytesToBase64(bytes: Uint8Array): string {
  let out = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) out += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(out);
}

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function dataUrlToBytes(url: string): { mime: string; bytes: Uint8Array } {
  const m = /^data:([^;,]+)((?:;[^;,]+)*),/.exec(url);
  if (!m) throw new Error("data URL inválida");
  const payload = url.slice(m[0].length);
  const isB64 = m[2].includes(";base64");
  return { mime: m[1], bytes: isB64 ? base64ToBytes(payload) : new TextEncoder().encode(decodeURIComponent(payload)) };
}

export const bytesToDataUrl = (bytes: Uint8Array, mime: string) => `data:${mime};base64,${bytesToBase64(bytes)}`;

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}
