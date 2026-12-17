import { useEffect, useRef } from "react";
import { useApp } from "../store";
import { ensureAssets, onBitmapLoaded, renderDocument } from "../render";

/** Vista de solo lectura del MISMO documento que se edita en Foto. */
export function DocPreview({ frame }: { frame?: "device" | "none" }) {
  const doc = useApp((s) => s.doc);
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!doc) return;
    const go = () => { const c = ref.current; if (!c) return; c.width = doc.width; c.height = doc.height; renderDocument(c.getContext("2d")!, doc); };
    void ensureAssets(doc).then(go); go();
    return onBitmapLoaded(go);
  }, [doc]);
  if (!doc) return null;
  return (
    <div className="preview-wrap">
      <div className={"preview-frame" + (frame === "device" ? " device" : "")} style={{ aspectRatio: `${doc.width}/${doc.height}` }}>
        <canvas ref={ref} />
      </div>
    </div>
  );
}
