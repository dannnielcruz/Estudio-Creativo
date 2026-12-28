import {
  CAPTION_HINT, HASHTAG_HINT, MAX_SLIDES, addCarouselMaster, addCarouselSlide, addParagraphStyle, addSpanElement, applyParagraphStyle, brandOf, carouselOfMaster, carouselOfSlide,
  createCarousel, defaultParagraphStyles, formatById, layersInArtboard, paragraphStylesOf, parseHashtags, platformLabel, removeCarouselMaster, removeSpanElement, setCarouselText,
  setLayerSpan, setSlideAlt, setSlideMaster, spanLayers, textLayersIn, updateLayer, type Artboard, type Carousel, type SpanKind, type StudioDocument,
} from "@estudio/document";
import { NumberInput } from "../components/NumberInput";
import { useApp } from "../store";
import { useVector } from "../vectorStore";
import { Section } from "../components/Panels";
import { Icon } from "../components/Icon";
import { useContent } from "./contentStore";
import { exportCarousel } from "./carouselExport";
import { moveCurrentSlide, openPreview, removeCurrentSlide } from "./carouselActions";

/** Texto de la publicación: se escribe aquí y viaja con el proyecto. */
function PostSection({ car, ab }: { car: Carousel; ab: Artboard }) {
  const preview = useApp((s) => s.preview); const endPreview = useApp((s) => s.endPreview);
  const index = car.slideIds.indexOf(ab.id);
  const tags = parseHashtags(car.hashtags ?? "").length;
  const caption = car.caption ?? "";
  return (
    <Section title="Publicación" defaultOpen>
      <div className="ct-texts" data-testid="post-section">
        <label className="ct-area"><span>Texto de la publicación</span>
          <textarea rows={4} maxLength={10000} value={caption} placeholder="Lo que acompaña a tus láminas…" data-testid="post-caption"
            onChange={(e) => preview((d) => setCarouselText(d, car.id, { caption: e.target.value }))} onBlur={() => endPreview("Editar texto de la publicación")} /></label>
        <small className={caption.length > CAPTION_HINT ? "ct-warn" : "muted"}>{caption.length} caracteres{caption.length > CAPTION_HINT ? ` · varias redes recortan a partir de ${CAPTION_HINT}` : ""}</small>
        <label className="ct-area"><span>Hashtags</span>
          <textarea rows={2} maxLength={4000} value={car.hashtags ?? ""} placeholder="#marca #novedad" data-testid="post-hashtags"
            onChange={(e) => preview((d) => setCarouselText(d, car.id, { hashtags: e.target.value }))} onBlur={() => endPreview("Editar hashtags")} /></label>
        <small className={tags > HASHTAG_HINT ? "ct-warn" : "muted"}>{tags} {tags === 1 ? "hashtag" : "hashtags"}{tags > HASHTAG_HINT ? ` · algunas redes solo admiten ${HASHTAG_HINT}` : ""}</small>
        {index >= 0 && <label className="ct-area"><span>Texto alternativo de la lámina {index + 1}</span>
          <textarea rows={2} maxLength={2000} value={car.alt?.[ab.id] ?? ""} placeholder="Describe la imagen para quien no puede verla" data-testid="post-alt"
            onChange={(e) => preview((d) => setSlideAlt(d, car.id, ab.id, e.target.value))} onBlur={() => endPreview("Editar texto alternativo")} /></label>}
      </div>
    </Section>
  );
}

const KINDS: [SpanKind, string][] = [["banda", "Banda"], ["circulo", "Círculo"], ["texto", "«Desliza»"], ["logo", "Logotipo"]];

function SharedControls({ doc, car, ab, onMaster }: { doc: StudioDocument; car: Carousel; ab: Artboard; onMaster: boolean }) {
  const commit = useApp((s) => s.commit); const toast = useApp((s) => s.toast); const switchWorkspace = useApp((s) => s.switchWorkspace); const set = useContent((s) => s.set);
  const master = doc.artboards.find((a) => a.id === car.masterId);
  const crossing = spanLayers(doc, car);
  const own = layersInArtboard(doc, ab);
  const styles = paragraphStylesOf(doc);
  const texts = textLayersIn(doc, ab.id);
  const inVector = () => { useVector.getState().setArtboard(ab.id); switchWorkspace("vector"); };
  return (
    <>
      <Section title="Cruza entre láminas" defaultOpen>
        <p className="hint small">Elementos que continúan de una lámina a la siguiente. Arrástralos sobre la lámina; se quedan en su sitio aunque reordenes.</p>
        <div className="btn-row">
          {KINDS.map(([k, label]) => <button key={k} className="btn sm" data-testid={`span-add-${k}`} disabled={k === "logo" && !brandOf(doc).logos.length}
            title={k === "logo" && !brandOf(doc).logos.length ? "Sube un logotipo en el kit de marca" : undefined}
            onClick={() => commit("Elemento que cruza", (d) => addSpanElement(d, car.id, ab.id, k).doc)}><Icon name="plus" size={13} />{label}</button>)}
        </div>
        {crossing.map((l) => (
          <div key={l.id} className="ct-shared" data-testid="span-item">
            {l.kind === "text"
              ? <input type="text" aria-label={l.name} value={l.text} onChange={(e) => commit("Editar texto", (d) => updateLayer(d, l.id, { text: e.target.value } as never))} />
              : <span>{l.name}</span>}
            <button className="btn sm" onClick={() => commit("Dejar de cruzar", (d) => setLayerSpan(d, car.id, l.id, false))}>Fijar aquí</button>
            <button className="btn sm icon" aria-label={`Quitar «${l.name}»`} onClick={() => commit("Quitar elemento", (d) => removeSpanElement(d, car.id, l.id))}><Icon name="trash" size={14} /></button>
          </div>
        ))}
        {own.length > 0 && (
          <label className="opt">Hacer que cruce
            <select aria-label="Capa de esta lámina que debe cruzar" data-testid="span-pick" value="" onChange={(e) => e.target.value && commit("Cruza láminas", (d) => setLayerSpan(d, car.id, e.target.value, true))}>
              <option value="">Elegir capa…</option>
              {own.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select></label>
        )}
      </Section>
      <Section title="Maestra y estilos" defaultOpen={false}>
        {!master ? (
          <>
            <p className="hint small">Una maestra repite logotipo, cuenta o pie en todas las láminas.</p>
            <button className="btn sm" data-testid="master-add" onClick={() => commit("Maestra del carrusel", (d) => addCarouselMaster(d, car.id).doc)}>Crear maestra</button>
          </>
        ) : (
          <>
            {!onMaster && <label className="ct-check"><input type="checkbox" data-testid="master-use" checked={!car.noMaster?.includes(ab.id)}
              onChange={(e) => commit("Usar maestra", (d) => setSlideMaster(d, car.id, ab.id, e.target.checked))} /><span>Mostrarla en esta lámina</span></label>}
            <div className="btn-row">
              <button className="btn sm" data-testid="master-edit" onClick={() => set({ selectedId: master.id })}>Editar textos</button>
              <button className="btn sm" onClick={() => { useVector.getState().setArtboard(master.id); switchWorkspace("vector"); }}>Diseñar en Vector</button>
              <button className="btn sm" data-testid="master-remove" onClick={() => commit("Quitar maestra", (d) => removeCarouselMaster(d, car.id))}>Quitar maestra</button>
            </div>
            <p className="hint small">En sus textos, {"{pagina}"} y {"{paginas}"} se cambian por el número de lámina y el total.</p>
          </>
        )}
        {!styles.length ? (
          <button className="btn sm ct-wide" data-testid="styles-create" onClick={() => commit("Crear estilos", (d) => defaultParagraphStyles(d).reduce(addParagraphStyle, d))}>Crear estilos de texto compartidos</button>
        ) : texts.map((l) => (
          <label key={l.id} className="ct-field"><span>{l.name}</span>
            <select aria-label={`Estilo de ${l.name}`} value={l.styleId ?? ""} data-testid="style-pick"
              onChange={(e) => { const v = e.target.value; commit("Estilo de texto", (d) => (v ? applyParagraphStyle(d, [l.id], v) : updateLayer(d, l.id, { styleId: undefined } as never))); if (v) toast("Vinculado: al cambiar el estilo cambian todas las láminas que lo usan."); }}>
              <option value="">Sin estilo</option>
              {styles.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select></label>
        ))}
        {styles.length > 0 && <p className="hint small">Edita los estilos en la pestaña Documento.</p>}
        <button className="btn sm ct-wide" onClick={inVector}>Afinar lámina en Vector</button>
      </Section>
    </>
  );
}

function ExportCarousel({ doc, car }: { doc: StudioDocument; car: Carousel }) {
  const ui = useContent(); const toast = useApp((s) => s.toast);
  const run = async () => {
    ui.set({ busy: "Exportando…" });
    try {
      if (await exportCarousel(doc, car, { ext: ui.ext, scale: ui.scale, zip: ui.zip }, (n, t) => ui.set({ busy: `Exportando ${n}/${t}` }))) toast(`${car.slideIds.length} láminas exportadas en orden`);
    } catch (e) { toast((e as Error).message || "No se pudo exportar.", "error"); } finally { ui.set({ busy: null }); }
  };
  return (
    <div className="ct-car-export">
      <div className="ct-field"><span>Tipo de imagen</span><div className="seg sm" role="group" aria-label="Tipo de imagen de las láminas"><button className={ui.ext === "png" ? "on" : ""} onClick={() => ui.set({ ext: "png" })}>PNG</button><button className={ui.ext === "jpg" ? "on" : ""} data-testid="car-jpg" onClick={() => ui.set({ ext: "jpg" })}>JPG</button></div></div>
      <label className="ct-check"><input type="checkbox" checked={ui.zip} data-testid="car-zip" onChange={(e) => ui.set({ zip: e.target.checked })} /><span>Todo en un .zip</span></label>
      <button className="btn primary ct-wide" disabled={!!ui.busy} onClick={run} data-testid="export-carousel"><Icon name="download" size={16} />{ui.busy ?? "Exportar carrusel"}</button>
      <p className="hint small">Láminas numeradas en orden{car.caption || car.hashtags || car.alt ? ", más un .txt con el texto de la publicación" : ""}.</p>
    </div>
  );
}

/** Lo que más se usa de un carrusel: ordenar, exportar y el texto de la publicación. */
export function CarouselPanel({ doc, ab }: { doc: StudioDocument; ab: Artboard }) {
  const ui = useContent(); const commit = useApp((s) => s.commit);
  const car = carouselOfSlide(doc, ab.id);
  const idx = car ? car.slideIds.indexOf(ab.id) : -1;
  const create = () => { let first = ""; commit("Crear carrusel", (d) => { const r = createCarousel(d, { formatId: ui.carouselFormat, slides: ui.slides, name: car ? `Carrusel ${d.content!.carousels.length + 1}` : "Carrusel" }); first = r.carousel.slideIds[0]; return r.doc; }); ui.set({ selectedId: first }); };
  return (
    <>
      <Section title="Carrusel" defaultOpen>
        {car && (
          <>
            <div className="ct-car" data-testid="carousel-controls">
              <strong>{car.name}</strong><small>Lámina {idx + 1} de {car.slideIds.length}</small>
              <div className="btn-row">
                <button className="btn sm" disabled={idx <= 0} onClick={() => moveCurrentSlide(-1)}>← Antes</button>
                <button className="btn sm" disabled={idx >= car.slideIds.length - 1} onClick={() => moveCurrentSlide(1)}>Después →</button>
                <button className="btn sm" data-testid="slide-add" disabled={car.slideIds.length >= MAX_SLIDES} onClick={() => commit("Agregar lámina", (d) => addCarouselSlide(d, car.id, ab.id))}>Duplicar</button>
                <button className="btn sm" disabled={car.slideIds.length <= 1} onClick={removeCurrentSlide}>Quitar</button>
              </div>
              <button className="btn sm ct-wide" data-testid="open-preview" onClick={openPreview}><Icon name="play" size={14} />Vista previa</button>
            </div>
            <ExportCarousel doc={doc} car={car} />
          </>
        )}
        <div className={car ? "ct-new" : undefined}>
          {car && <h4>Crear otro carrusel</h4>}
          <label className="ct-field"><span>Láminas</span><NumberInput min={2} max={MAX_SLIDES} aria-label="Número de láminas" value={ui.slides} onValue={(slides) => ui.set({ slides: Math.round(slides) })} /></label>
          <label className="ct-area"><span>Red y tamaño</span><select value={ui.carouselFormat} aria-label="Formato del carrusel" onChange={(e) => ui.set({ carouselFormat: e.target.value })}>
            {["ig-carousel", "ig-square", "li-post", "pin"].map((id) => <option key={id} value={id}>{platformLabel(formatById(id)!.platform)} · {formatById(id)!.width}×{formatById(id)!.height}</option>)}</select></label>
          <button className="btn ct-wide" data-testid="make-carousel" onClick={create}>{car ? "Crear otro carrusel" : "Crear carrusel"}</button>
        </div>
      </Section>
      {car && <PostSection car={car} ab={ab} />}
    </>
  );
}

/** Lo compartido entre láminas (cruces, maestra y estilos). */
export function CarouselShared({ doc, ab }: { doc: StudioDocument; ab: Artboard }) {
  const car = carouselOfSlide(doc, ab.id);
  const shared = car ?? carouselOfMaster(doc, ab.id);
  if (!shared) return null;
  return <SharedControls doc={doc} car={shared} onMaster={!car} ab={car ? ab : doc.artboards.find((a) => a.id === shared.slideIds[0])!} />;
}
