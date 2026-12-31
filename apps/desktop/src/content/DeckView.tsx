import {
  IMAGE_SLOT, SLIDE_LAYOUTS, deckSlides, decksOf, duplicateSlide, layersInArtboard, moveSlide, patchStyled, removeDeck, removeSlide, renameDeck,
  type Artboard, type Deck, type StudioDocument, type TextLayer,
} from "@estudio/document";
import { useApp } from "../store";
import { useVector } from "../vectorStore";
import { Section } from "../components/Panels";
import { Icon } from "../components/Icon";
import { PanelPin } from "../touch/PanelPin";
import { ArtboardCanvas, fitBox, useBox } from "./artboardRender";
import { currentDeck, exportDeckPdf, newPresentation, newSlide, openBrandManual, placeSlideImage, startPresenting } from "./deckActions";
import { useContent } from "./contentStore";
import { openDeckTemplates } from "./deckTemplateStore";

/** Presentación elegida y lámina elegida (o la primera). */
function useDeck(): { doc: StudioDocument; deck: Deck | null; slides: Artboard[]; slide: Artboard | null } | null {
  const doc = useApp((s) => s.doc); useContent((s) => s.deckId); const slideId = useContent((s) => s.slideId);
  if (!doc) return null;
  const deck = currentDeck(); const slides = deck ? deckSlides(doc, deck) : [];
  return { doc, deck, slides, slide: slides.find((a) => a.id === slideId) ?? slides[0] ?? null };
}

export function DeckLeft() {
  const sel = useDeck(); const set = useContent((s) => s.set);
  if (!sel) return null;
  const { doc, deck } = sel; const decks = decksOf(doc); const hasManual = decks.some((d) => d.kind === "manual");
  return (
    <aside className="sidepanel ct-left" aria-label="Presentaciones"><PanelPin side="left" />
      <Section title="Presentaciones">
        {decks.map((d) => (
          <button key={d.id} className={"ct-row" + (deck?.id === d.id ? " on" : "")} aria-pressed={deck?.id === d.id} data-testid="deck-row" onClick={() => set({ deckId: d.id, slideId: null })}>
            <span className="ct-row-name">{d.name}</span><small>{d.slides.length}</small>
          </button>
        ))}
        <button className="btn ct-wide" data-testid="deck-new" onClick={newPresentation}><Icon name="plus" size={14} /> Nueva presentación</button>
        <button className="btn ct-wide" data-testid="deck-templates" onClick={openDeckTemplates}><Icon name="library" size={14} /> Desde plantilla</button>
        <button className="btn ct-wide" data-testid="deck-manual" onClick={() => openBrandManual()}><Icon name="palette" size={14} /> {hasManual ? "Abrir el manual de marca" : "Crear manual de marca"}</button>
        {deck?.kind === "manual" && <>
          <button className="btn ct-wide" data-testid="deck-regenerate" onClick={() => openBrandManual(true)}>Volver a generar desde el kit</button>
          <p className="hint small">Reemplaza las láminas del manual con lo que hay ahora en el kit de marca. Deshacer recupera las anteriores.</p>
        </>}
      </Section>
      {deck && <Section title="Añadir lámina">
        <div className="deck-layouts">
          {SLIDE_LAYOUTS.map((l) => <button key={l.id} className="btn sm" data-testid={`slide-add-${l.id}`} onClick={() => newSlide(l.id)}>{l.label}</button>)}
        </div>
      </Section>}
    </aside>
  );
}

export function DeckStage() {
  const sel = useDeck(); const set = useContent((s) => s.set); const commit = useApp((s) => s.commit);
  const [boxRef, size] = useBox<HTMLDivElement>();
  if (!sel) return null;
  const { doc, deck, slides, slide } = sel;
  if (!deck || !slide) return (
    <div className="ct-stage" data-testid="deck-stage">
      <div className="ct-stage-main">
        <div className="deck-empty">
          <Icon name="play" size={28} />
          <p>Crea una presentación desde cero o un manual de marca con tus logotipos, colores y tipografías.</p>
          <div className="btn-row">
            <button className="btn primary" data-testid="deck-empty-templates" onClick={openDeckTemplates}>Elegir una plantilla</button>
            <button className="btn" data-testid="deck-empty-new" onClick={newPresentation}>Nueva presentación</button>
            <button className="btn" data-testid="deck-empty-manual" onClick={() => openBrandManual()}>Crear manual de marca</button>
          </div>
        </div>
      </div>
    </div>
  );
  const index = slides.indexOf(slide);
  const fit = fitBox(slide.width, slide.height, Math.max(50, size.width - 48), Math.max(50, size.height - 24), 1);
  return (
    <div className="ct-stage" data-testid="deck-stage">
      <div className="ct-stage-top">
        <strong>Lámina {index + 1} de {slides.length}</strong><small>{slide.name}</small>
        <span className="grow" />
        <button className="btn sm" data-testid="slide-edit-vector" title="Mover, redimensionar y añadir elementos con Vector" onClick={() => { useVector.getState().setArtboard(slide.id); useApp.getState().switchWorkspace("vector"); }}>Editar en Vector</button>
        <button className="btn sm" data-testid="deck-pdf" onClick={() => void exportDeckPdf()}><Icon name="download" size={14} /> PDF</button>
        <button className="btn sm primary" data-testid="deck-present" onClick={() => startPresenting()}><Icon name="play" size={14} /> Presentar</button>
      </div>
      <div className="ct-stage-main" ref={boxRef}>
        <div className="ct-frame" style={{ width: fit.width, height: fit.height }} data-testid="deck-frame">
          <ArtboardCanvas doc={doc} ab={slide} width={fit.width} height={fit.height} label={`Lámina ${index + 1}`} />
        </div>
      </div>
      <div className="ct-strip" role="listbox" aria-label="Láminas">
        {slides.map((a, i) => {
          const b = fitBox(a.width, a.height, 96, 60, 1);
          return (
            <button key={a.id} role="option" aria-selected={a.id === slide.id} className={"ct-thumb" + (a.id === slide.id ? " on" : "")} data-testid="slide-thumb" onClick={() => set({ slideId: a.id })}>
              <span className="ct-thumb-art"><ArtboardCanvas doc={doc} ab={a} width={b.width} height={b.height} label={a.name} /></span>
              <small>{i + 1}. {a.name}</small>
            </button>
          );
        })}
      </div>
      <div className="deck-slide-actions">
        <button className="btn sm" disabled={index <= 0} data-testid="slide-earlier" onClick={() => commit("Mover lámina", (d) => moveSlide(d, deck.id, slide.id, index - 1))}>← Antes</button>
        <button className="btn sm" disabled={index >= slides.length - 1} data-testid="slide-later" onClick={() => commit("Mover lámina", (d) => moveSlide(d, deck.id, slide.id, index + 1))}>Después →</button>
        <button className="btn sm" data-testid="slide-duplicate" onClick={() => { let id = slide.id; commit("Duplicar lámina", (d) => { const r = duplicateSlide(d, deck.id, slide.id); id = r.slideId; return r.doc; }); set({ slideId: id }); }}>Duplicar</button>
        <button className="btn sm" data-testid="slide-delete" onClick={() => { commit("Quitar lámina", (d) => removeSlide(d, deck.id, slide.id)); set({ slideId: slides[index + 1]?.id ?? slides[index - 1]?.id ?? null }); }}><Icon name="trash" size={14} /> Quitar</button>
      </div>
    </div>
  );
}

export function DeckRight() {
  const sel = useDeck(); const commit = useApp((s) => s.commit); const preview = useApp((s) => s.preview); const endPreview = useApp((s) => s.endPreview);
  if (!sel) return null;
  const { doc, deck, slide } = sel;
  const layers = slide ? layersInArtboard(doc, slide) : [];
  const texts = layers.filter((l): l is TextLayer => l.kind === "text").sort((a, b) => a.y - b.y || a.x - b.x);
  const slot = layers.some((l) => l.kind === "shape" && l.name === IMAGE_SLOT);
  return (
    <aside className="sidepanel ct-right" aria-label="Lámina"><PanelPin side="right" />
      {deck && <Section title="Presentación">
        <label className="ct-area"><span>Nombre</span><input key={deck.id} data-testid="deck-name" defaultValue={deck.name} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== deck.name) commit("Renombrar presentación", (d) => renameDeck(d, deck.id, v)); }} /></label>
        <button className="btn sm ct-wide" data-testid="deck-delete" onClick={() => { commit("Eliminar presentación", (d) => removeDeck(d, deck.id)); useContent.getState().set({ deckId: null, slideId: null }); }}><Icon name="trash" size={14} /> Eliminar presentación</button>
      </Section>}
      {slide && <Section title="Textos de la lámina">
        {texts.length === 0 && <p className="hint">Esta lámina no tiene texto.</p>}
        {texts.map((l, i) => (
          <label key={l.id} className="ct-area"><span>Texto {i + 1}</span>
            <textarea rows={Math.min(5, Math.max(1, l.text.split("\n").length))} data-testid="slide-text" value={l.text}
              onChange={(e) => { const text = e.target.value; preview((d) => ({ ...d, updatedAt: Date.now(), layers: d.layers.map((x) => (x.id === l.id && x.kind === "text" ? patchStyled(x, { text }) : x)) })); }}
              onBlur={() => endPreview("Texto de la lámina")} />
          </label>
        ))}
        <button className="btn ct-wide" data-testid="slide-image" onClick={() => void placeSlideImage(slide.id)}><Icon name="image" size={14} /> {slot ? "Poner la imagen" : "Añadir una imagen"}</button>
        <p className="hint small">Para mover o cambiar el tamaño de algo, usa «Editar en Vector».</p>
      </Section>}
    </aside>
  );
}
