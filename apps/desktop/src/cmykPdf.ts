/** PDF en CMYK de un documento en modo CMYK: textos y formas vectoriales con sus tintas exactas (ADR 0107). */
import { applyInks, approxCmykBytes, extendBleed, groupIsPlain, groupOf, type PdfCmykVector, type StudioDocument } from "@estudio/document";
import { createCanvas, ensureAssets, renderDocument } from "./render";
import { iccReady, iccRgbaToCmyk, useIcc } from "./icc";

export function rgbToCmykBytes(rgb: Uint8Array): Uint8Array {
  const rgba = new Uint8Array((rgb.length / 3) * 4);
  for (let i = 0, j = 0; i < rgb.length; i += 3, j += 4) { rgba[j] = rgb[i]; rgba[j + 1] = rgb[i + 1]; rgba[j + 2] = rgb[i + 2]; rgba[j + 3] = 255; }
  return iccReady() ? iccRgbaToCmyk(rgba) : approxCmykBytes(rgba);
}

/** Última capa que obliga a aplanar lo de abajo (ajuste, recorte o grupo con mezcla), o −1. */
function flattenUpTo(d: StudioDocument): number {
  let up = -1;
  d.layers.forEach((l, i) => {
    if (!l.visible) return;
    const g = l.groupId ? groupOf(d, l.groupId) : null;
    if ((l.kind === "raster" && l.adjustsBelow) || l.clip || (g && !groupIsPlain(g))) up = i;
    else if (up === i - 1 && i > 0 && l.groupId && l.groupId === d.layers[i - 1].groupId) up = i;
  });
  // las capas recortadas encima de la última van con ella
  while (up >= 0 && d.layers[up + 1]?.clip) up++;
  return up;
}

export async function cmykVector(d: StudioDocument, print?: { bleedMm: number; marks: boolean }, whole = true): Promise<PdfCmykVector> {
  await ensureAssets(d);
  const icc = iccReady() ? useIcc.getState().profile : null;
  const out: PdfCmykVector = { convert: rgbToCmykBytes, ...(icc ? { icc: icc.bytes, profileName: icc.name } : {}) };
  const upTo = flattenUpTo(d);
  if (upTo >= 0) {
    const c = createCanvas(d.width, d.height); const ctx = c.getContext("2d", { willReadFrequently: true })!;
    renderDocument(ctx, { ...d, layers: d.layers.slice(0, upTo + 1) }, { transparent: true });
    out.flatten = { upTo, piece: { x: 0, y: 0, width: d.width, height: d.height, pxW: c.width, pxH: c.height, rgba: ctx.getImageData(0, 0, c.width, c.height).data } };
  }
  if (print) {
    const bleedPx = Math.round((Math.max(0, print.bleedMm) * (d.setup?.dpi ?? 300)) / 25.4);
    out.print = { bleedPx, marks: print.marks };
    if (bleedPx && whole) {
      const c = createCanvas(d.width, d.height); const ctx = c.getContext("2d", { willReadFrequently: true })!;
      renderDocument(ctx, d);
      const ext = extendBleed(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height, bleedPx);
      const cmyk = iccReady() ? iccRgbaToCmyk(ext.data) : approxCmykBytes(ext.data);
      out.print.bleedImage = { cmyk: applyInks(cmyk, ext.data, d.print), width: ext.width, height: ext.height };
    }
  }
  return out;
}
