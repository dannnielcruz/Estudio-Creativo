import { useMemo } from "react";
import { DECK_TEMPLATES, addDeckFromTemplate, createDocument, deckSlides, type DeckTemplate, type StudioDocument } from "@estudio/document";
import { useApp } from "../store";
import { Shell } from "../components/WarpDialogs";
import { ArtboardCanvas } from "./artboardRender";
import { closeDeckTemplates, createFromTemplate, useDeckTemplates } from "./deckTemplateStore";
import "../components/creative.css";

export function DeckTemplateDialog() {
  return useDeckTemplates((s) => s.open) ? <Body /> : null;
}

/** Vista de una plantilla con la marca y los logotipos del proyecto, en un documento aparte. */
function Card({ doc, tpl }: { doc: StudioDocument; tpl: DeckTemplate }) {
  const sample = useMemo(() => {
    const blank = { ...createDocument({ width: 1920, height: 1080, background: "#ffffff" }), brand: doc.brand, assets: doc.assets };
    const made = addDeckFromTemplate(blank, tpl.id, { id: `muestra-${tpl.id}` });
    return { doc: made.doc, slides: deckSlides(made.doc, made.deck) };
  }, [doc.brand, doc.assets, tpl.id]);
  const [first, ...rest] = sample.slides;
  return (
    <button type="button" className="tpl-card" data-testid={`deck-template-${tpl.id}`} onClick={() => createFromTemplate(tpl.id)}>
      {first && <ArtboardCanvas doc={sample.doc} ab={first} width={400} height={225} label={tpl.name} />}
      <span className="tpl-strip" aria-hidden>{rest.slice(0, 3).map((a) => <ArtboardCanvas key={a.id} doc={sample.doc} ab={a} width={78} height={44} />)}</span>
      <b>{tpl.name}</b>
      <small>{tpl.hint} · {sample.slides.length} láminas</small>
    </button>
  );
}

function Body() {
  const doc = useApp((s) => s.doc);
  if (!doc) return null;
  return (
    <Shell title="Plantillas de presentación" id="deck-templates-title" wide okLabel="Listo" onCancel={closeDeckTemplates} onOk={closeDeckTemplates}>
      <div className="tpl-grid">{DECK_TEMPLATES.map((t) => <Card key={t.id} doc={doc} tpl={t} />)}</div>
    </Shell>
  );
}
