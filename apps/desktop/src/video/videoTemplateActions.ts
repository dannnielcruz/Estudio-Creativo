import {
  VIDEO_TEMPLATES, addMedia, addVideoTemplate, brandOf, newMediaClip, placeClipStack, updateVideo, type StudioDocument, type VideoTemplateId,
} from "@estudio/document";
import { useApp } from "../store";
import { importMediaFile } from "./mediaStore";
import { player, useVideo } from "./videoStore";

/** El logotipo principal de la marca como archivo, para ponerlo sobre la entrada y el cierre. */
async function logoFile(doc: StudioDocument): Promise<File | null> {
  const kit = brandOf(doc); const logo = kit.logos.find((l) => l.variant === "principal") ?? kit.logos[0];
  const asset = logo && doc.assets[logo.assetId];
  if (!logo || !asset?.src) return null;
  try { return new File([await (await fetch(asset.src)).blob()], `${logo.name}.${asset.mime.includes("svg") ? "svg" : asset.mime.includes("jpeg") ? "jpg" : "png"}`, { type: asset.mime }); }
  catch { return null; }
}

export async function insertVideoTemplate(id: VideoTemplateId) {
  const app = useApp.getState(), doc = app.doc;
  if (!doc || app.readOnly) { app.toast("Abre primero un proyecto."); return; }
  const tpl = VIDEO_TEMPLATES.find((t) => t.id === id)!;
  const at = player.time;
  const file = id === "intro" || id === "cierre" ? await logoFile(doc) : null;
  const logo = file ? await importMediaFile(file) : null;
  let clipIds: string[] = [];
  app.commit(`Plantilla: ${tpl.name}`, (d) => {
    const made = addVideoTemplate(d, id, at); clipIds = made.clipIds;
    if (!logo || logo.kind !== "image") return made.doc;
    const u = Math.min(d.width, d.height) / 1080;
    const fit = Math.min(d.width / Math.max(1, logo.width), d.height / Math.max(1, logo.height));
    const scale = Math.min((420 * u) / (logo.width * fit), (190 * u) / (logo.height * fit));
    const clip = newMediaClip(logo, 0.2, { duration: tpl.duration - 0.2, scale: Math.round(scale * 1000) / 1000, y: Math.round(-(id === "intro" ? 270 : 340) * u), enter: { type: "salto", duration: 0.45 } });
    // Encima de la plantilla recién puesta.
    return updateVideo(made.doc, (v) => placeClipStack(addMedia(v, logo), [clip], at));
  });
  useVideo.setState({ selected: clipIds.slice(-1) });
  setTimeout(() => player.refresh(), 0);
  app.toast("Plantilla puesta en el cabezal. Toca un texto o una placa para cambiarlo.");
}
