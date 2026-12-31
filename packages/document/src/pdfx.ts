/**
 * PDF de una página con la imagen en CMYK. Con un perfil ICC se genera como PDF/X-4 (perfil incrustado como
 * intención de salida, metadatos XMP, TrimBox, ID). Sin perfil es un PDF CMYK normal (DeviceCMYK) y NO se declara PDF/X.
 * La compresión se inyecta (`deflate`) para funcionar en navegador (CompressionStream) y en pruebas (zlib).
 * Hecho a mano para no añadir dependencias; no está validado con un preflight oficial (Acrobat/callas).
 */
export interface PdfCmykOptions {
  /** CMYK de 8 bits por canal, `width*height*4` bytes, 0 = sin tinta. */
  cmyk: Uint8Array;
  width: number;
  height: number;
  /** Resolución con la que se calcula el tamaño de página (puntos = px × 72 / dpi). */
  dpi?: number;
  title?: string;
  /** Sangrado en px a cada lado: `width`/`height` ya lo incluyen y el tamaño final (TrimBox) es la imagen menos ese margen. */
  bleedPx?: number;
  /** Marcas de corte en las cuatro esquinas, fuera del sangrado (la página crece para alojarlas). */
  marks?: boolean;
  /** Perfil ICC CMYK: activa PDF/X-4. */
  icc?: Uint8Array;
  /** Nombre legible de la condición de impresión (descripción del perfil). */
  profileName?: string;
  deflate(data: Uint8Array): Promise<Uint8Array>;
  now?: Date;
}

/** Largo, separación y margen extra de las marcas de corte (puntos). */
export const CROP_MARK = { len: 14, gap: 3, pad: 2 };

/**
 * Añade sangrado a una imagen RGBA repitiendo el borde (los píxeles de la orilla se prolongan `b` px hacia fuera).
 * Es la opción segura cuando no hay contenido más allá del lienzo.
 */
export function extendBleed(rgba: Uint8ClampedArray, w: number, h: number, b: number): { data: Uint8ClampedArray; width: number; height: number } {
  b = Math.max(0, Math.round(b));
  if (!b) return { data: rgba, width: w, height: h };
  const W = w + 2 * b, H = h + 2 * b, out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    const sy = Math.min(h - 1, Math.max(0, y - b));
    for (let x = 0; x < W; x++) {
      const sx = Math.min(w - 1, Math.max(0, x - b));
      const si = (sy * w + sx) * 4, di = (y * W + x) * 4;
      out[di] = rgba[si]; out[di + 1] = rgba[si + 1]; out[di + 2] = rgba[si + 2]; out[di + 3] = rgba[si + 3];
    }
  }
  return { data: out, width: W, height: H };
}

const enc = new TextEncoder();
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const num = (n: number) => String(Math.round(n * 1000) / 1000);

/** Cadena PDF: ASCII entre paréntesis o UTF-16BE en hexadecimal si hay otros caracteres. */
export function pdfText(s: string): string {
  if (/^[\x20-\x7e]*$/.test(s)) return `(${s.replace(/[\\()]/g, "\\$&")})`;
  let h = "FEFF"; for (let i = 0; i < s.length; i++) h += s.charCodeAt(i).toString(16).padStart(4, "0");
  return `<${h}>`;
}
const xmlEsc = (s: string) => s.replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]!);

/** Metadatos XMP; con `x4` declaran PDF/X-4. */
export function pdfXmp(title: string, now: Date, x4: boolean): Uint8Array {
  const iso = now.toISOString().replace(/\.\d+Z$/, "+00:00");
  return enc.encode(`<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:pdf="http://ns.adobe.com/pdf/1.3/" xmlns:pdfxid="http://www.npes.org/pdfx/ns/id/" xmlns:xmpMM="http://ns.adobe.com/xap/1.0/mm/">
<dc:format>application/pdf</dc:format><dc:title><rdf:Alt><rdf:li xml:lang="x-default">${xmlEsc(title)}</rdf:li></rdf:Alt></dc:title>
<xmp:CreateDate>${iso}</xmp:CreateDate><xmp:ModifyDate>${iso}</xmp:ModifyDate><xmp:MetadataDate>${iso}</xmp:MetadataDate><xmp:CreatorTool>Estudio Creativo</xmp:CreatorTool>
<pdf:Producer>Estudio Creativo</pdf:Producer><pdf:Trapped>False</pdf:Trapped>${x4 ? "<pdfxid:GTS_PDFXVersion>PDF/X-4</pdfxid:GTS_PDFXVersion>" : ""}
<xmpMM:DocumentID>uuid:${hex(crypto.getRandomValues(new Uint8Array(16)))}</xmpMM:DocumentID>
</rdf:Description></rdf:RDF></x:xmpmeta>
<?xpacket end="w"?>`);
}

export async function encodePdfCmyk(o: PdfCmykOptions): Promise<Uint8Array> {
  const dpi = o.dpi ?? 300;
  const bPx = Math.max(0, Math.min(Math.floor((Math.min(o.width, o.height) - 1) / 2), Math.round(o.bleedPx ?? 0)));
  const b = (bPx * 72) / dpi;
  const IW = (o.width * 72) / dpi, IH = (o.height * 72) / dpi; // imagen completa (con sangrado)
  const W = IW - 2 * b, H = IH - 2 * b; // tamaño final
  const S = o.marks ? b + CROP_MARK.gap + CROP_MARK.len + CROP_MARK.pad : b; // margen de la página alrededor del tamaño final
  const title = o.title || "Sin título", now = o.now ?? new Date();
  const p2 = (n: number) => String(n).padStart(2, "0");
  const d = `${now.getUTCFullYear()}${p2(now.getUTCMonth() + 1)}${p2(now.getUTCDate())}${p2(now.getUTCHours())}${p2(now.getUTCMinutes())}${p2(now.getUTCSeconds())}`;
  const pdfDate = `(D:${d}Z)`;
  const x = !!o.icc && o.icc.length > 0;
  const imgData = await o.deflate(o.cmyk.subarray(0, o.width * o.height * 4));
  const iccData = x ? await o.deflate(o.icc!) : null;
  const condition = o.profileName || "Perfil CMYK";

  const xmp = pdfXmp(title, now, x);

  const parts: Uint8Array[] = []; const offsets: number[] = []; let pos = 0;
  const push = (b: Uint8Array | string) => { const u = typeof b === "string" ? enc.encode(b) : b; parts.push(u); pos += u.length; };
  const obj = (n: number, dict: string, stream?: Uint8Array) => {
    offsets[n] = pos;
    push(`${n} 0 obj\n`);
    if (stream) { push(`<< ${dict} /Length ${stream.length} >>\nstream\n`); push(stream); push("\nendstream\nendobj\n"); }
    else push(`${dict}\nendobj\n`);
  };

  push("%PDF-1.6\n%\xE2\xE3\xCF\xD3\n");
  obj(1, `<< /Type /Catalog /Pages 2 0 R /Metadata 8 0 R${x ? " /OutputIntents [6 0 R]" : ""} >>`);
  obj(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  const rect = (x0: number, y0: number, x1: number, y1: number) => `[${num(x0)} ${num(y0)} ${num(x1)} ${num(y1)}]`;
  const media = rect(0, 0, W + 2 * S, H + 2 * S), trim = rect(S, S, S + W, S + H), bleed = rect(S - b, S - b, S + W + b, S + H + b);
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox ${media} /TrimBox ${trim} /BleedBox ${bleed} /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
  obj(4, `/Type /XObject /Subtype /Image /Width ${o.width} /Height ${o.height} /ColorSpace ${x ? "[/ICCBased 7 0 R]" : "/DeviceCMYK"} /BitsPerComponent 8 /Filter /FlateDecode`, imgData);
  let draw = `q ${num(IW)} 0 0 ${num(IH)} ${num(S - b)} ${num(S - b)} cm /Im0 Do Q`;
  if (o.marks) {
    // Marcas en negro de registro (todas las tintas) de 0,25 pt, fuera del sangrado.
    const off = b + CROP_MARK.gap, L = CROP_MARK.len, lines: string[] = [];
    for (const [cx, sx] of [[S, -1], [S + W, 1]] as const) for (const [cy, sy] of [[S, -1], [S + H, 1]] as const) {
      lines.push(`${num(cx + sx * off)} ${num(cy)} m ${num(cx + sx * (off + L))} ${num(cy)} l S`);
      lines.push(`${num(cx)} ${num(cy + sy * off)} m ${num(cx)} ${num(cy + sy * (off + L))} l S`);
    }
    draw += ` q 1 1 1 1 K 0.25 w ${lines.join(" ")} Q`;
  }
  const content = enc.encode(draw);
  obj(5, "", content);
  if (x) {
    obj(6, `<< /Type /OutputIntent /S /GTS_PDFX /OutputConditionIdentifier ${pdfText(condition)} /OutputCondition ${pdfText(condition)} /Info ${pdfText(condition)} /RegistryName (http://www.color.org) /DestOutputProfile 7 0 R >>`);
    obj(7, "/N 4 /Alternate /DeviceCMYK /Filter /FlateDecode", iccData!);
  } else { obj(6, "null"); obj(7, "null"); }
  obj(8, "/Type /Metadata /Subtype /XML", xmp);
  obj(9, `<< /Title ${pdfText(title)} /Producer (Estudio Creativo) /Creator (Estudio Creativo) /CreationDate ${pdfDate} /ModDate ${pdfDate} /Trapped /False${x ? " /GTS_PDFXVersion (PDF/X-4)" : ""} >>`);

  const xref = pos;
  let t = `xref\n0 10\n0000000000 65535 f \n`;
  for (let i = 1; i <= 9; i++) t += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  const id = hex(crypto.getRandomValues(new Uint8Array(16)));
  t += `trailer\n<< /Size 10 /Root 1 0 R /Info 9 0 R /ID [<${id}> <${id}>] >>\nstartxref\n${xref}\n%%EOF\n`;
  push(t);
  const out = new Uint8Array(pos); let o2 = 0; for (const p of parts) { out.set(p, o2); o2 += p.length; }
  return out;
}
