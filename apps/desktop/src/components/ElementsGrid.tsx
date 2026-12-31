import { useMemo } from "react";
import { ELEMENTS, ELEMENT_CATEGORIES, brandOf, createDocument, buildElement, type BrandKit, type ElementDef } from "@estudio/document";
import { createCanvas, renderLayers } from "../render";
import { useApp } from "../store";
import { placeElement } from "../elementActions";
import "./creative.css";

/** Miniatura dibujada con la marca del proyecto, sobre gris medio para que se vean los elementos claros y oscuros. */
function preview(def: ElementDef, kit: BrandKit): string {
  const width = 220, height = Math.round((width * def.h) / def.w), pad = 8;
  const layers = buildElement(def.id, { width, kit, x: pad, y: pad });
  const c = createCanvas(width + pad * 2, height + pad * 2);
  const doc = { ...createDocument({ width: c.width, height: c.height, background: "#ffffff" }), layers };
  renderLayers(c.getContext("2d")!, doc, { allLayers: layers });
  return c.toDataURL("image/png");
}

export function ElementsGrid({ onInserted }: { onInserted(): void }) {
  const kit = useApp((s) => (s.doc ? brandOf(s.doc) : undefined));
  const thumbs = useMemo(() => new Map(kit ? ELEMENTS.map((e) => [e.id, preview(e, kit)]) : []), [kit]);
  return (
    <div className="el-grid lib-scroll" data-testid="elements-grid">
      {ELEMENT_CATEGORIES.map((cat) => [
        <h3 key={cat.id} className="el-head">{cat.label}</h3>,
        ...ELEMENTS.filter((e) => e.category === cat.id).map((e) => (
          <button key={e.id} type="button" className="el-card" data-testid={`element-${e.id}`} onClick={() => void placeElement(e.id).then((ok) => ok && onInserted())}>
            <span className="el-art">{thumbs.get(e.id) && <img src={thumbs.get(e.id)} alt="" />}</span>
            <small>{e.name}</small>
          </button>
        )),
      ])}
    </div>
  );
}
