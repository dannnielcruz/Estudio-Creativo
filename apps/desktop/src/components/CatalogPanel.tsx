import { useMemo, useState } from "react";
import {
  CATALOG_LABELS, SETTING_GROUPS, allTags, catalogPhotos, emptyFilter, filterPhotos, metaOf, normalizeAdjustments, resetSettings, setPhotoMeta, syncSettings,
  type CatalogFlag, type CatalogLabel,
} from "@estudio/document";
import { useApp } from "../store";
import { useDevelop } from "../developStore";

/** Fotos a las que se aplican las acciones: la selección de la tira, o la foto activa. */
export function targetIds(): string[] {
  const { activeLayerId } = useApp.getState(); const sel = useDevelop.getState().catSel;
  return sel.length ? sel : activeLayerId ? [activeLayerId] : [];
}
export const rate = (n: number | null) => { const ids = targetIds(); if (ids.length) useApp.getState().commit(n ? `Valorar ${n} estrellas` : "Quitar valoración", (d) => setPhotoMeta(d, ids, { rating: n })); };
export const flag = (f: CatalogFlag | null) => { const ids = targetIds(); if (ids.length) useApp.getState().commit(f === "pick" ? "Marcar como elegida" : f === "reject" ? "Marcar como rechazada" : "Quitar marca", (d) => setPhotoMeta(d, ids, { flag: f })); };
export const labelPhotos = (l: CatalogLabel | null) => { const ids = targetIds(); if (ids.length) useApp.getState().commit("Etiqueta de color", (d) => setPhotoMeta(d, ids, { label: l })); };

/** Catálogo de fotos de Revelado: valoración, marcas, etiquetas, palabras clave, filtros y ajustes en lote. */
export function CatalogPanel() {
  const doc = useApp((s) => s.doc); const activeId = useApp((s) => s.activeLayerId);
  const { catSel, filter, groups, setCatSel, setFilter, setGroups } = useDevelop();
  const [tag, setTag] = useState(""); const app = useApp.getState();
  const photos = useMemo(() => (doc ? catalogPhotos(doc) : []), [doc]);
  const visible = useMemo(() => filterPhotos(photos, filter), [photos, filter]);
  const tags = useMemo(() => allTags(photos), [photos]);
  const active = photos.find((p) => p.id === activeId);
  const ids = catSel.length ? catSel : active ? [active.id] : [];
  const m = active ? metaOf(active) : {};
  const rating = m.rating ?? 0;
  const patchF = (p: Partial<typeof filter>) => setFilter({ ...filter, ...p });
  const addTag = () => { const t = tag.trim(); if (!t || !ids.length) return; app.commit("Palabra clave", (d) => setPhotoMeta(d, ids, { addTags: [t] })); setTag(""); };
  const toggleGroup = (g: (typeof groups)[number]) => setGroups(groups.includes(g) ? groups.filter((x) => x !== g) : [...groups, g]);
  const sync = () => {
    if (!active || ids.length < 2 || !groups.length) return;
    const from = normalizeAdjustments(active.adjustments); const to = ids.filter((i) => i !== active.id);
    app.commit("Sincronizar ajustes", (d) => syncSettings(d, from, to, groups));
    app.toast(`Ajustes sincronizados con ${to.length} foto${to.length === 1 ? "" : "s"}`);
  };
  const reset = () => { if (!ids.length || !groups.length) return; app.commit("Restablecer ajustes en lote", (d) => resetSettings(d, ids, groups)); app.toast(`Restablecido en ${ids.length} foto${ids.length === 1 ? "" : "s"}`); };

  if (!photos.length) return <span className="hint small">Importa fotos para valorarlas, marcarlas y ajustarlas en lote.</span>;
  return (
    <div className="catalog" data-testid="catalog-panel">
      <div className="hint small">{ids.length > 1 ? `${ids.length} fotos seleccionadas` : active?.name ?? "Ninguna foto"} · {visible.length} de {photos.length} visibles</div>
      <div className="cat-stars" role="radiogroup" aria-label="Valoración">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} role="radio" aria-checked={rating === n} className={"cat-star" + (n <= rating ? " on" : "")} data-rating={n} title={`${n} estrella${n > 1 ? "s" : ""} (tecla ${n})`} aria-label={`${n} estrellas`} disabled={!ids.length} onClick={() => rate(rating === n ? null : n)}>★</button>
        ))}
      </div>
      <div className="btn-row">
        <button className={"btn sm" + (m.flag === "pick" ? " primary" : "")} data-flag="pick" disabled={!ids.length} title="Elegida (P)" onClick={() => flag(m.flag === "pick" ? null : "pick")}>⚑ Elegida</button>
        <button className={"btn sm" + (m.flag === "reject" ? " primary" : "")} data-flag="reject" disabled={!ids.length} title="Rechazada (X)" onClick={() => flag(m.flag === "reject" ? null : "reject")}>✕ Rechazada</button>
      </div>
      <div className="cat-labels" aria-label="Etiqueta de color">
        {CATALOG_LABELS.map((l) => <button key={l.id} className={"cat-label" + (m.label === l.id ? " on" : "")} style={{ background: l.color }} data-label={l.id} title={l.label} aria-label={l.label} disabled={!ids.length} onClick={() => labelPhotos(m.label === l.id ? null : l.id)} />)}
      </div>
      <div className="row">
        <input value={tag} placeholder="Palabra clave" aria-label="Palabra clave" onChange={(e) => setTag(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addTag()} style={{ flex: 1, minWidth: 0 }} data-testid="cat-tag-input" />
        <button className="btn sm" disabled={!ids.length || !tag.trim()} onClick={addTag}>Añadir</button>
      </div>
      {(m.tags?.length ?? 0) > 0 && <div className="chips">{m.tags!.map((t) => <button key={t} className="btn sm" title="Quitar palabra clave" onClick={() => app.commit("Quitar palabra clave", (d) => setPhotoMeta(d, ids, { removeTags: [t] }))}>{t} ×</button>)}</div>}

      <div className="hint small" style={{ marginTop: 8 }}>Filtrar</div>
      <div className="cat-filter">
        <select aria-label="Valoración mínima" value={filter.minRating ?? 0} data-testid="cat-f-rating" onChange={(e) => patchF({ minRating: +e.target.value || undefined })}>
          <option value={0}>Cualquier valoración</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{"★".repeat(n)} o más</option>)}
        </select>
        <select aria-label="Marca" value={filter.flag ?? ""} data-testid="cat-f-flag" onChange={(e) => patchF({ flag: (e.target.value || null) as never })}>
          <option value="">Cualquier marca</option><option value="pick">Elegidas</option><option value="reject">Rechazadas</option><option value="any">Con marca</option>
        </select>
        <select aria-label="Etiqueta" value={filter.label ?? ""} onChange={(e) => patchF({ label: (e.target.value || null) as CatalogLabel | null })}>
          <option value="">Cualquier etiqueta</option>{CATALOG_LABELS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
        </select>
        {tags.length > 0 && <select aria-label="Palabra clave" value={filter.tag ?? ""} onChange={(e) => patchF({ tag: e.target.value || undefined })}><option value="">Cualquier palabra</option>{tags.map((t) => <option key={t}>{t}</option>)}</select>}
        <select aria-label="Revelado" value={filter.edited == null ? "" : filter.edited ? "y" : "n"} onChange={(e) => patchF({ edited: e.target.value === "" ? null : e.target.value === "y" })}>
          <option value="">Con o sin ajustes</option><option value="y">Con ajustes</option><option value="n">Sin ajustes</option>
        </select>
        <input value={filter.text ?? ""} placeholder="Buscar por nombre" aria-label="Buscar por nombre" onChange={(e) => patchF({ text: e.target.value || undefined })} />
        {!emptyFilter(filter) && <button className="link" onClick={() => setFilter({})}>Quitar filtros</button>}
      </div>

      <div className="hint small" style={{ marginTop: 8 }}>Ajustes en lote</div>
      <div className="btn-row">
        <button className="btn sm" disabled={!visible.length} onClick={() => setCatSel(visible.map((p) => p.id))} data-act="select-visible">Seleccionar visibles</button>
        <button className="btn sm" disabled={!catSel.length} onClick={() => setCatSel([])}>Soltar selección</button>
      </div>
      <div className="cat-groups" data-testid="cat-groups">
        {SETTING_GROUPS.map((g) => <label key={g.id} className="opt"><input type="checkbox" checked={groups.includes(g.id)} onChange={() => toggleGroup(g.id)} /> {g.label}</label>)}
      </div>
      <div className="btn-row">
        <button className="btn sm" disabled={!active || ids.length < 2 || !groups.length} data-act="sync" title="Copia los ajustes marcados de la foto activa a las demás de la selección" onClick={sync}>Sincronizar con la selección</button>
        <button className="btn sm" disabled={!ids.length || !groups.length} data-act="reset-batch" onClick={reset}>Restablecer selección</button>
      </div>
      <span className="hint small kbd-hint">Ctrl/⌘+clic o Mayús+clic en la tira para elegir varias fotos.</span>
    </div>
  );
}
