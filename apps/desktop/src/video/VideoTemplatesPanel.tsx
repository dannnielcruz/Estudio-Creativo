import { useMemo } from "react";
import { VIDEO_TEMPLATES, addVideoTemplate, createDocument, frameAt, getVideo, type StudioDocument, type VideoTemplateId } from "@estudio/document";
import { useApp } from "../store";
import { createCanvas } from "../render";
import { drawFrame } from "./engine";
import { insertVideoTemplate } from "./videoTemplateActions";
import "../components/creative.css";

/** Cómo se ve la plantilla ya armada, con la marca y la proporción del proyecto. */
function preview(doc: StudioDocument, id: VideoTemplateId): string {
  const blank = { ...createDocument({ width: doc.width, height: doc.height }), brand: doc.brand };
  const video = getVideo(addVideoTemplate(blank, id, 0, `muestra-${id}`).doc);
  const k = 240 / Math.max(doc.width, doc.height);
  const c = createCanvas(Math.max(2, Math.round(doc.width * k)), Math.max(2, Math.round(doc.height * k)));
  const t = VIDEO_TEMPLATES.find((v) => v.id === id)!.duration - 0.6;
  drawFrame(c.getContext("2d")!, video, doc.width, t, { video: () => null, image: () => null }, frameAt(video, t));
  return c.toDataURL("image/png");
}

export function VideoTemplatesPanel() {
  const doc = useApp((s) => s.doc)!;
  const thumbs = useMemo(() => new Map(VIDEO_TEMPLATES.map((t) => [t.id, preview(doc, t.id)])), [doc.brand, doc.width, doc.height]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <p className="vid-help">Plantillas con los colores y tipografías de tu marca. Se ponen en el cabezal y todo se puede cambiar.</p>
      <div className="preset-grid" data-testid="video-templates">
        {VIDEO_TEMPLATES.map((t) => (
          <button key={t.id} className="preset-card" data-testid={`video-template-${t.id}`} title={t.hint} onClick={() => void insertVideoTemplate(t.id)}>
            <img src={thumbs.get(t.id)} alt="" style={{ maxWidth: "100%", maxHeight: 96, borderRadius: "var(--r-clip)" }} />
            <b>{t.name}</b>
          </button>
        ))}
      </div>
    </>
  );
}
