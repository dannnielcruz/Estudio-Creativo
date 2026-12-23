import { useMemo } from "react";
import {
  GALLERY_TEMPLATES, PLATFORMS, SOCIAL_FORMATS, TEMPLATE_CATEGORIES, addCarouselSlide, addTemplateArtboard, brandOf, brandRoles, buildTemplate, contentOf, createCarousel, createDocument,
  duplicateArtboard, formatById, formatsOf, layersInArtboard, moveCarouselSlide, newRasterLayer, planBatchExport, removeArtboardWithLayers, removeCarouselSlide, resizeToFormats,
  safeRect, textLayersIn, updateLayer, addLayer, platformLabel, type Artboard, type SocialFormat, type StudioDocument,
} from "@estudio/document";
import { useApp } from "../store";
import { useVector } from "../vectorStore";
import { Section } from "../components/Panels";
import { Icon } from "../components/Icon";
import { saveFile } from "../platform";
import { ArtboardCanvas, fitBox, useBox } from "./artboardRender";
import { useContent } from "./contentStore";
import { exportSocial } from "./export";
import { ColorControl } from "../color";

const formatOf = (ab: Pick<Artboard, "width" | "height">): SocialFormat | undefined => SOCIAL_FORMATS.find((f) => f.width === ab.width && f.height === ab.height);

/** Miniatura de una plantilla en el formato elegido, con el kit de marca actual. */
function TemplateThumb({ doc, templateId, format }: { doc: StudioDocument; templateId: string; format: SocialFormat }) {
  const kit = brandOf(doc);
  const tdoc = useMemo(() => {
    const d = createDocument({ width: format.width, height: format.height, background: "#ffffff" });
    return { ...d, layers: buildTemplate(templateId, format.width, format.height, { kit, safe: safeRect(format) }) };
  }, [kit, templateId, format]);
  const box = fitBox(format.width, format.height, 128, 112, 1);
  return <ArtboardCanvas doc={tdoc} ab={tdoc.artboards[0]} width={box.width} height={box.height} label={`Plantilla ${templateId}`} />;
}

export function SafeOverlay({ ab, format }: { ab: Artboard; format?: SocialFormat }) {
  const w = ab.width, h = ab.height;
  const s = format ? safeRect(format) : { x: w * 0.06, y: h * 0.06, width: w * 0.88, height: h * 0.88 };
  const fs = Math.max(w, h) * 0.018;
  return (
    <svg className="ct-safe" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden data-testid="safe-overlay">
      <path className="ct-safe-out" fillRule="evenodd" d={`M0 0H${w}V${h}H0Z M${s.x} ${s.y}H${s.x + s.width}V${s.y + s.height}H${s.x}Z`} />
      <rect className="ct-safe-in" x={s.x} y={s.y} width={s.width} height={s.height} />
      {format?.avoid.map((a) => (
        <g key={a.label}>
          <rect className="ct-avoid" x={a.x * w} y={a.y * h} width={a.width * w} height={a.height * h} />
          <text className="ct-avoid-t" x={a.x * w + fs * 0.6} y={a.y * h + fs * 1.6} fontSize={fs}>{a.label}</text>
        </g>
      ))}
    </svg>
  );
}

export function SocialLeft() {
  const doc = useApp((s) => s.doc)!; const commit = useApp((s) => s.commit);
  const ui = useContent(); const f = formatById(ui.formatId) ?? SOCIAL_FORMATS[0];
  const add = (templateId: string) => {
    let id = ""; commit(`Nueva publicación (${platformLabel(f.platform)})`, (d) => { const r = addTemplateArtboard(d, { formatId: f.id, templateId }); id = r.artboard.id; return r.doc; });
    ui.set({ selectedId: id });
  };
  return (
    <aside className="sidepanel ct-left" aria-label="Plantillas">
      <Section title="Plataforma">
        <div className="ct-chips" role="group" aria-label="Plataforma">
          {PLATFORMS.map((p) => (
            <button key={p.id} className={"ct-chip" + (ui.platform === p.id ? " on" : "")} aria-pressed={ui.platform === p.id} data-testid={`platform-${p.id}`}
              onClick={() => ui.set({ platform: p.id, formatId: formatsOf(p.id)[0].id })}>{p.label}</button>
          ))}
        </div>
      </Section>
      <Section title="Formato">
        <div className="ct-list" role="radiogroup" aria-label="Formato">
          {formatsOf(ui.platform).map((x) => (
            <button key={x.id} role="radio" aria-checked={x.id === f.id} className={"ct-row" + (x.id === f.id ? " on" : "")} data-testid={`format-${x.id}`} onClick={() => ui.set({ formatId: x.id })}>
              <span className="ct-row-name">{x.name}</span><small>{x.width}×{x.height}</small>
            </button>
          ))}
        </div>
        {f.note && <p className="hint small">{f.note}</p>}
      </Section>
      <Section title="Plantillas">
        {TEMPLATE_CATEGORIES.map((c) => {
          const list = GALLERY_TEMPLATES.filter((t) => t.category === c.id);
          return (
            <div key={c.id} className="ct-cat">
              <h4>{c.label}</h4>
              <div className="ct-gallery">
                {list.map((t) => (
                  <button key={t.id} className="ct-tpl" data-testid={`tpl-${t.id}`} onClick={() => add(t.id)} title={`Crear «${t.name}» en ${f.name}`}>
                    <span className="ct-tpl-art"><TemplateThumb doc={doc} templateId={t.id} format={f} /></span><span className="ct-tpl-name">{t.name}</span>
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </Section>
    </aside>
  );
}

export function useSelected(): { doc: StudioDocument; ab: Artboard } | null {
  const doc = useApp((s) => s.doc); const selectedId = useContent((s) => s.selectedId);
  if (!doc) return null;
  const ab = doc.artboards.find((a) => a.id === selectedId) ?? doc.artboards[0];
  return ab ? { doc, ab } : null;
}

export function SocialStage() {
  const sel = useSelected(); const ui = useContent();
  const [boxRef, size] = useBox<HTMLDivElement>();
  if (!sel) return null;
  const { doc, ab } = sel; const fmt = formatOf(ab);
  const fit = fitBox(ab.width, ab.height, Math.max(50, size.width - 48), Math.max(50, size.height - 24), 1.5);
  const cars = contentOf(doc).carousels;
  const empty = layersInArtboard(doc, ab).length === 0;
  return (
    <div className="ct-stage" data-testid="social-stage">
      <div className="ct-stage-top">
        <strong title={ab.name}>{ab.name}</strong><small>{ab.width}×{ab.height}{fmt ? ` · ${platformLabel(fmt.platform)}` : ""}</small>
        <span className="grow" />
        <label className="ct-switch"><input type="checkbox" checked={ui.showSafe} onChange={(e) => ui.set({ showSafe: e.target.checked })} data-testid="toggle-safe" />Zonas seguras</label>
      </div>
      <div className="ct-stage-main" ref={boxRef}>
        <div className="ct-frame" style={{ width: fit.width, height: fit.height }} data-testid="stage-frame">
          <ArtboardCanvas doc={doc} ab={ab} width={fit.width} height={fit.height} />
          {ui.showSafe && <SafeOverlay ab={ab} format={fmt} />}
          {empty && <div className="ct-empty"><Icon name="post" size={22} /><p>Mesa vacía. Elige una plantilla a la izquierda o dibuja en Vector.</p></div>}
        </div>
      </div>
      <div className="ct-strip" role="listbox" aria-label="Mesas del proyecto">
        {doc.artboards.map((a) => {
          const b = fitBox(a.width, a.height, 92, 68, 1); const car = cars.find((c) => c.slideIds.includes(a.id));
          return (
            <button key={a.id} role="option" aria-selected={a.id === ab.id} className={"ct-thumb" + (a.id === ab.id ? " on" : "")} data-testid="artboard-thumb" data-name={a.name} onClick={() => ui.set({ selectedId: a.id })} title={`${a.name} · ${a.width}×${a.height}`}>
              <span className="ct-thumb-art"><ArtboardCanvas doc={doc} ab={a} width={b.width} height={b.height} /></span>
              <small>{car ? `${car.slideIds.indexOf(a.id) + 1}/${car.slideIds.length} · ` : ""}{a.name}</small>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function TextEditor({ doc, ab }: { doc: StudioDocument; ab: Artboard }) {
  const preview = useApp((s) => s.preview); const endPreview = useApp((s) => s.endPreview); const commit = useApp((s) => s.commit);
  const roles = brandRoles(brandOf(doc)); const texts = textLayersIn(doc, ab.id);
  if (!texts.length) return <p className="hint">Esta mesa no tiene textos.</p>;
  return (
    <div className="ct-texts">
      {texts.map((l) => (
        <div key={l.id} className="ct-text">
          <label><span>{l.name}</span>
            <textarea rows={l.text.includes("\n") || l.text.length > 28 ? 3 : 1} value={l.text} data-testid="text-field" aria-label={l.name}
              onChange={(e) => preview((d) => updateLayer(d, l.id, { text: e.target.value } as never))} onBlur={() => endPreview("Editar texto")} /></label>
          <div className="ct-text-tools">
            <label className="opt" title="Tamaño"><Icon name="text" size={14} /><input type="number" min={8} max={1000} value={Math.round(l.fontSize)} aria-label={`Tamaño de ${l.name}`}
              onChange={(e) => commit("Tamaño de texto", (d) => updateLayer(d, l.id, { fontSize: Math.max(8, Math.min(1000, +e.target.value || 8)) } as never))} /></label>
            <ColorControl label={`Color de ${l.name}`} value={/^#[0-9a-f]{6}$/i.test(l.color) ? l.color : "#000000"} onChange={(c) => preview((d) => updateLayer(d, l.id, { color: c } as never))} onCommit={() => endPreview("Color de texto")} />
            {Object.entries(roles).slice(0, 5).map(([r, c]) => <button key={r} className="ct-dot" style={{ background: c }} aria-label={`Color de marca ${r}`} title={`Color de marca: ${r}`}
              onClick={() => commit("Color de marca", (d) => updateLayer(d, l.id, { color: c } as never))} />)}
          </div>
        </div>
      ))}
    </div>
  );
}

export function SocialRight() {
  const sel = useSelected(); const ui = useContent(); const commit = useApp((s) => s.commit); const toast = useApp((s) => s.toast); const switchWorkspace = useApp((s) => s.switchWorkspace);
  if (!sel) return null;
  const { doc, ab } = sel; const kit = brandOf(doc); const content = contentOf(doc);
  const car = content.carousels.find((c) => c.slideIds.includes(ab.id)); const idx = car ? car.slideIds.indexOf(ab.id) : -1;
  const others = SOCIAL_FORMATS.filter((f) => !(f.width === ab.width && f.height === ab.height));
  const pick = new Set(ui.sizePick);
  const togglePlatform = (p: string, on: boolean) => { const ids = others.filter((f) => f.platform === p).map((f) => f.id); ui.set({ sizePick: on ? [...new Set([...ui.sizePick, ...ids])] : ui.sizePick.filter((x) => !ids.includes(x)) }); };
  const make = () => {
    const ids = ui.sizePick.filter((id) => others.some((f) => f.id === id)); if (!ids.length) return;
    let created: Artboard[] = []; commit(`Redimensionar a ${ids.length} formatos`, (d) => { const r = resizeToFormats(d, ab.id, ids); created = r.created; return r.doc; });
    if (created.length) { ui.set({ selectedId: created[0].id, sizePick: [] }); toast(`${created.length} versiones creadas. Revísalas en la tira inferior.`); }
  };
  const scopeIds = ui.scope === "todas" ? doc.artboards.map((a) => a.id) : ui.scope === "carrusel" && car ? car.slideIds : [ab.id];
  const run = async () => {
    const items = planBatchExport(doc, scopeIds, { scale: ui.scale, ext: ui.ext }); if (!items.length) return;
    ui.set({ busy: "Exportando 0/" + items.length });
    try {
      const out = await exportSocial(doc, items, ui.ext, (n, t) => ui.set({ busy: `Exportando ${n}/${t}` }));
      const zip = out.name.endsWith(".zip");
      if (await saveFile({ blob: out.blob, defaultName: out.name, filterName: zip ? "ZIP" : ui.ext.toUpperCase(), extensions: [zip ? "zip" : ui.ext] })) toast(items.length > 1 ? `${items.length} imágenes exportadas` : "Imagen exportada");
    } catch (e) { toast((e as Error).message || "No se pudo exportar.", "error"); } finally { ui.set({ busy: null }); }
  };
  const insertLogo = (assetId: string, name: string) => {
    const a = doc.assets[assetId]; if (!a) return;
    const w = Math.round(ab.width * 0.2), h = Math.round((w * a.height) / a.width);
    const fmt = formatOf(ab); const s = fmt ? safeRect(fmt) : { x: ab.width * 0.06, y: ab.height * 0.06, width: ab.width * 0.88, height: ab.height * 0.88 };
    const layer = { ...newRasterLayer(doc, name, assetId, { width: w, height: h }), x: Math.round(ab.x + s.x + s.width - w), y: Math.round(ab.y + s.y) };
    commit("Insertar logotipo", (d) => addLayer(d, layer, null));
  };
  return (
    <aside className="sidepanel ct-right" aria-label="Ajustes de la publicación">
      <Section title="Textos"><TextEditor doc={doc} ab={ab} /></Section>
      <Section title="Todos los tamaños" defaultOpen>
        <p className="hint small">Rehace este diseño en otros formatos: posiciones proporcionales y fondos que cubren la mesa. Luego afina a mano.</p>
        {PLATFORMS.map((p) => {
          const list = others.filter((f) => f.platform === p.id); if (!list.length) return null;
          const all = list.every((f) => pick.has(f.id));
          return (
            <fieldset key={p.id} className="ct-sizes"><legend><label><input type="checkbox" checked={all} onChange={(e) => togglePlatform(p.id, e.target.checked)} data-testid={`size-all-${p.id}`} />{p.label}</label></legend>
              {list.map((f) => <label key={f.id} className="ct-check"><input type="checkbox" checked={pick.has(f.id)} data-testid={`size-${f.id}`} onChange={(e) => ui.set({ sizePick: e.target.checked ? [...ui.sizePick, f.id] : ui.sizePick.filter((x) => x !== f.id) })} /><span>{f.name}</span><small>{f.width}×{f.height}</small></label>)}
            </fieldset>
          );
        })}
        <button className="btn primary ct-wide" disabled={!ui.sizePick.length} onClick={make} data-testid="make-sizes">Crear {ui.sizePick.length || ""} versiones</button>
      </Section>
      <Section title="Carrusel">
        <div className="grid2">
          <label className="opt">Diapositivas<input type="number" min={2} max={20} value={ui.slides} aria-label="Número de diapositivas" onChange={(e) => ui.set({ slides: Math.max(2, Math.min(20, +e.target.value || 2)) })} /></label>
          <label className="opt">Formato<select value={ui.carouselFormat} aria-label="Formato del carrusel" onChange={(e) => ui.set({ carouselFormat: e.target.value })}>
            {["ig-carousel", "ig-square", "li-post", "pin"].map((id) => <option key={id} value={id}>{platformLabel(formatById(id)!.platform)} {formatById(id)!.width}×{formatById(id)!.height}</option>)}</select></label>
        </div>
        <button className="btn ct-wide" data-testid="make-carousel" onClick={() => { let first = ""; commit("Crear carrusel", (d) => { const r = createCarousel(d, { formatId: ui.carouselFormat, slides: ui.slides, name: "Carrusel" }); first = r.carousel.slideIds[0]; return r.doc; }); ui.set({ selectedId: first }); }}>Crear carrusel</button>
        {car && (
          <div className="ct-car" data-testid="carousel-controls">
            <strong>{car.name}</strong><small>Diapositiva {idx + 1} de {car.slideIds.length}</small>
            <div className="btn-row">
              <button className="btn sm" disabled={idx <= 0} onClick={() => commit("Mover diapositiva", (d) => moveCarouselSlide(d, car.id, idx, idx - 1))}>← Antes</button>
              <button className="btn sm" disabled={idx >= car.slideIds.length - 1} onClick={() => commit("Mover diapositiva", (d) => moveCarouselSlide(d, car.id, idx, idx + 1))}>Después →</button>
              <button className="btn sm" data-testid="slide-add" onClick={() => { commit("Agregar diapositiva", (d) => addCarouselSlide(d, car.id, ab.id)); }}>Duplicar</button>
              <button className="btn sm" disabled={car.slideIds.length <= 1} onClick={() => commit("Quitar diapositiva", (d) => removeCarouselSlide(d, car.id, ab.id))}>Quitar</button>
            </div>
          </div>
        )}
      </Section>
      <Section title="Exportar">
        <div className="ct-field"><span>Qué exportar</span>
          <div className="seg sm" role="group" aria-label="Qué exportar">
            <button className={ui.scope === "uno" ? "on" : ""} onClick={() => ui.set({ scope: "uno" })}>Esta mesa</button>
            <button className={ui.scope === "todas" ? "on" : ""} onClick={() => ui.set({ scope: "todas" })} data-testid="scope-all">Todas ({doc.artboards.length})</button>
            {car && <button className={ui.scope === "carrusel" ? "on" : ""} onClick={() => ui.set({ scope: "carrusel" })}>Carrusel</button>}
          </div></div>
        <div className="ct-field"><span>Escala</span><div className="seg sm"><button className={ui.scale === 1 ? "on" : ""} onClick={() => ui.set({ scale: 1 })}>1×</button><button className={ui.scale === 2 ? "on" : ""} onClick={() => ui.set({ scale: 2 })}>2×</button></div></div>
        <div className="ct-field"><span>Formato</span><div className="seg sm"><button className={ui.ext === "png" ? "on" : ""} onClick={() => ui.set({ ext: "png" })}>PNG</button><button className={ui.ext === "jpg" ? "on" : ""} onClick={() => ui.set({ ext: "jpg" })}>JPG</button></div></div>
        <p className="hint small">{scopeIds.length > 1 ? `${scopeIds.length} imágenes en un .zip, en carpetas por plataforma.` : "Una imagen."}</p>
        <button className="btn primary ct-wide" disabled={!!ui.busy} onClick={run} data-testid="export-batch"><Icon name="download" size={16} />{ui.busy ?? (scopeIds.length > 1 ? `Exportar ${scopeIds.length} imágenes` : "Exportar imagen")}</button>
      </Section>
      <Section title="Marca" defaultOpen={false}>
        <p className="hint small">Kit «{kit.name}»: las plantillas nuevas usan sus colores y tipografías.</p>
        <div className="ct-swatches">{kit.colors.map((c) => <span key={c.id} className="ct-swatch" style={{ background: c.value }} title={`${c.name} ${c.value}`} />)}</div>
        {kit.logos.length > 0 && <div className="ct-logos">{kit.logos.map((l) => (
          <button key={l.id} className="ct-logo" title={`Insertar «${l.name}» en esta mesa`} aria-label={`Insertar «${l.name}» en esta mesa`} onClick={() => insertLogo(l.assetId, l.name)}><img src={doc.assets[l.assetId]?.src} alt={l.name} /></button>))}</div>}
        <div className="btn-row">
          <button className="btn sm" onClick={() => switchWorkspace("marca")}>Editar kit de marca</button>
          <button className="btn sm" data-testid="edit-in-vector" onClick={() => { useVector.getState().setArtboard(ab.id); switchWorkspace("vector"); }} title="Mueve y ajusta las capas de esta mesa con las herramientas de Vector">Afinar en Vector</button>
        </div>
      </Section>
      <Section title="Mesa" defaultOpen={false}>
        <div className="btn-row">
          <button className="btn sm" onClick={() => { let id = ""; commit("Duplicar mesa", (d) => { const r = duplicateArtboard(d, ab.id); id = r.artboard?.id ?? ""; return r.doc; }); if (id) ui.set({ selectedId: id }); }}>Duplicar</button>
          <button className="btn sm" disabled={doc.artboards.length <= 1} data-testid="artboard-delete" onClick={() => { commit("Eliminar mesa", (d) => removeArtboardWithLayers(d, ab.id)); ui.set({ selectedId: null }); }}>Eliminar</button>
        </div>
      </Section>
    </aside>
  );
}
