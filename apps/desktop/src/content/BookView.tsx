import { linkToNewFrame } from "../components/FrameControls";
import { StyledTextarea } from "../components/StyledTextarea";
import { useState } from "react";
import { NumberInput } from "../components/NumberInput";
import { mergeAt, mergeCells, splitCell,
  addBookPage, addLayer, addMaster, addParagraphStyle, applyParagraphStyle, bookMasters, bookOf, bookPages, defaultParagraphStyles, detachParagraphStyle, masterOf, moveBookPage,
  newTable, pageNumber, paragraphStylesOf, parseTableText, removeBookPage, removeMaster, removeParagraphStyle, removeTable, setDefaultMaster, setPageMaster, setStartNumber, styleFromLayer,
  tablesOf, updateLayer, updateParagraphStyle, upsertTable, withMaster, layersInArtboard, type Artboard, type StudioDocument, type TableSpec, type TextLayer, type Layer, newTextLayer,
} from "@estudio/document";
import { useApp } from "../store";
import { useVector } from "../vectorStore";
import { Section } from "../components/Panels";
import { Icon } from "../components/Icon";
import { FontSelect } from "../components/FontSelect";
import { exportBookPdf } from "../vectorActions";
import { ArtboardCanvas, fitBox, useBox } from "./artboardRender";
import { previewText, useTextPreview } from "../textPreview";
import { withTextPreview } from "../textOps";
import { useContent } from "./contentStore";
import { ColorControl } from "../color";
import { PanelPin } from "../touch/PanelPin";

/** Página seleccionada (o la primera) y su documento con la maestra por detrás. */
function usePage(): { doc: StudioDocument; page: Artboard } | null {
  const doc = useApp((s) => s.doc); const selectedId = useContent((s) => s.selectedId);
  if (!doc) return null;
  const pages = bookPages(doc); const page = pages.find((a) => a.id === selectedId) ?? pages[0];
  return page ? { doc, page } : null;
}

const colorOk = (c: string) => (/^#[0-9a-f]{6}$/i.test(c) ? c : "#000000");

export function BookLeft() {
  const doc = useApp((s) => s.doc)!; const commit = useApp((s) => s.commit);
  const book = bookOf(doc); const masters = bookMasters(doc); const styles = paragraphStylesOf(doc);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <aside className="sidepanel ct-left" aria-label="Maestras y estilos"><PanelPin side="left" />
      <Section title="Páginas maestras">
        <p className="hint small">Lo que pones en una maestra (número de página, filetes, logotipo) aparece detrás de cada página. Escribe {"{pagina}"} para el número y {"{paginas}"} para el total.</p>
        {masters.length === 0 && <p className="hint">Aún no hay maestras.</p>}
        {masters.map((m) => (
          <div key={m.id} className="ct-row book-master" data-testid="master-row">
            <span className="ct-row-name">{m.name}{book.defaultMaster === m.id ? " · predeterminada" : ""}</span>
            <span className="btn-row">
              <button className="btn sm" title="Dibujar en esta maestra con Vector" onClick={() => { useVector.getState().setArtboard(m.id); useApp.getState().switchWorkspace("vector"); }}>Editar</button>
              <button className="btn sm" disabled={book.defaultMaster === m.id} onClick={() => commit("Maestra predeterminada", (d) => setDefaultMaster(d, m.id))}>Usar en todas</button>
              <button className="btn sm" aria-label={`Quitar ${m.name}`} onClick={() => commit("Quitar maestra", (d) => removeMaster(d, m.id))}><Icon name="trash" size={14} /></button>
            </span>
          </div>
        ))}
        <button className="btn ct-wide" data-testid="master-add" onClick={() => commit("Nueva página maestra", (d) => addMaster(d).doc)}><Icon name="plus" size={14} /> Nueva maestra</button>
      </Section>
      <Section title="Estilos de párrafo">
        {styles.length === 0 && <button className="btn ct-wide" data-testid="styles-basic" onClick={() => commit("Estilos básicos", (d) => defaultParagraphStyles(d).reduce(addParagraphStyle, d))}>Crear estilos básicos con mi marca</button>}
        {styles.map((s) => (
          <div key={s.id} className="book-style" data-testid="style-row">
            <button className={"ct-row" + (open === s.id ? " on" : "")} onClick={() => setOpen(open === s.id ? null : s.id)} aria-expanded={open === s.id}>
              <span className="ct-row-name" style={{ fontFamily: s.fontFamily, fontWeight: s.bold ? 700 : 400, fontStyle: s.italic ? "italic" : "normal" }}>{s.name}</span><small>{s.fontSize}px</small>
            </button>
            {open === s.id && (
              <div className="book-style-edit">
                <label className="opt">Nombre<input value={s.name} onChange={(e) => commit("Renombrar estilo", (d) => updateParagraphStyle(d, s.id, { name: e.target.value.slice(0, 60) || "Estilo" }))} /></label>
                <FontSelect value={s.fontFamily} onChange={(f) => commit("Tipografía del estilo", (d) => updateParagraphStyle(d, s.id, { fontFamily: f }))}
                  onPreview={(css) => previewText([s.id], css ? { fontFamily: css } : null)} />
                <div className="grid2">
                  <label className="opt">Tamaño<NumberInput min={6} max={400} data-testid="style-size" value={s.fontSize} onValue={(n) => commit("Tamaño del estilo", (d) => updateParagraphStyle(d, s.id, { fontSize: n }))} /></label>
                  <label className="opt">Interlineado<NumberInput min={0.8} max={3} step={0.1} value={s.lineHeight} onValue={(n) => commit("Interlineado del estilo", (d) => updateParagraphStyle(d, s.id, { lineHeight: n }))} /></label>
                </div>
                <div className="btn-row">
                  <button className={"btn sm" + (s.bold ? " on" : "")} aria-pressed={s.bold} onClick={() => commit("Negrita del estilo", (d) => updateParagraphStyle(d, s.id, { bold: !s.bold }))}><b>N</b></button>
                  <button className={"btn sm" + (s.italic ? " on" : "")} aria-pressed={s.italic} onClick={() => commit("Cursiva del estilo", (d) => updateParagraphStyle(d, s.id, { italic: !s.italic }))}><i>K</i></button>
                  {(["left", "center", "right"] as const).map((a) => <button key={a} className={"btn sm" + (s.align === a ? " on" : "")} aria-pressed={s.align === a} onClick={() => commit("Alineación del estilo", (d) => updateParagraphStyle(d, s.id, { align: a }))}>{a === "left" ? "Izq." : a === "center" ? "Centro" : "Der."}</button>)}
                  <ColorControl label="Color del estilo" value={colorOk(s.color)} onChange={(c) => useApp.getState().preview((d) => updateParagraphStyle(d, s.id, { color: c }))} onCommit={() => useApp.getState().endPreview("Color del estilo")} />
                  <button className="btn sm" aria-label={`Quitar ${s.name}`} onClick={() => commit("Quitar estilo", (d) => removeParagraphStyle(d, s.id))}><Icon name="trash" size={14} /></button>
                </div>
              </div>
            )}
          </div>
        ))}
        <p className="hint small">Cambia un estilo y todo el texto vinculado se actualiza.</p>
      </Section>
    </aside>
  );
}

export function BookStage() {
  const sel = usePage(); const ui = useContent();
  const trying = useTextPreview((s) => s.patch); // repinta al probar una fuente
  const [boxRef, size] = useBox<HTMLDivElement>();
  if (!sel) return null;
  const { doc, page } = sel; const pages = bookPages(doc);
  const view = withMaster(doc, page.id);
  const fit = fitBox(page.width, page.height, Math.max(50, size.width - 48), Math.max(50, size.height - 24), 1.5);
  const empty = layersInArtboard(doc, page).length === 0;
  return (
    <div className="ct-stage" data-testid="book-stage">
      <div className="ct-stage-top">
        <strong>Página {pageNumber(doc, page.id)} de {pages.length + bookOf(doc).startNumber - 1}</strong><small>{page.width}×{page.height} · {masterOf(doc, page.id)?.name ?? "sin maestra"}</small>
        <span className="grow" />
        <button className="btn sm" data-testid="book-edit-vector" onClick={() => { useVector.getState().setArtboard(page.id); useApp.getState().switchWorkspace("vector"); }} title="Dibujar y mover capas de esta página con Vector">Afinar en Vector</button>
      </div>
      <div className="ct-stage-main" ref={boxRef}>
        <div className="ct-frame" style={{ width: fit.width, height: fit.height }} data-testid="book-frame">
          <ArtboardCanvas doc={trying ? withTextPreview(view) : view} ab={page} width={fit.width} height={fit.height} label={`Página ${pageNumber(doc, page.id)}`} />
          {empty && <div className="ct-empty"><Icon name="file" size={22} /><p>Página vacía. Añade texto o una tabla en el panel de la derecha.</p></div>}
        </div>
      </div>
      <div className="ct-strip" role="listbox" aria-label="Páginas del documento">
        {pages.map((a, i) => {
          const b = fitBox(a.width, a.height, 80, 68, 1);
          return (
            <button key={a.id} role="option" aria-selected={a.id === page.id} className={"ct-thumb" + (a.id === page.id ? " on" : "")} data-testid="page-thumb" onClick={() => ui.set({ selectedId: a.id })} title={`${a.name}`}>
              <span className="ct-thumb-art"><ArtboardCanvas doc={withMaster(doc, a.id)} ab={a} width={b.width} height={b.height} /></span>
              <small>{pageNumber(doc, a.id)} · {a.name}{i === -1 ? "" : ""}</small>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function PageSection({ doc, page }: { doc: StudioDocument; page: Artboard }) {
  const commit = useApp((s) => s.commit); const ui = useContent();
  const pages = bookPages(doc); const idx = pages.findIndex((p) => p.id === page.id); const masters = bookMasters(doc); const book = bookOf(doc);
  const own = page.id in book.pageMaster ? book.pageMaster[page.id] : undefined;
  return (
    <Section title="Página">
      <div className="btn-row">
        <button className="btn sm" data-testid="page-add" onClick={() => { let id = ""; commit("Nueva página", (d) => { const r = addBookPage(d); id = r.page.id; return r.doc; }); ui.set({ selectedId: id }); }}><Icon name="plus" size={14} /> Nueva</button>
        <button className="btn sm" data-testid="page-copy" onClick={() => { let id = ""; commit("Duplicar página", (d) => { const r = addBookPage(d, { copyOf: page.id }); id = r.page.id; return r.doc; }); ui.set({ selectedId: id }); }}>Duplicar</button>
        <button className="btn sm" disabled={pages.length <= 1} data-testid="page-delete" onClick={() => { commit("Quitar página", (d) => removeBookPage(d, page.id)); ui.set({ selectedId: null }); }}>Quitar</button>
      </div>
      <div className="btn-row">
        <button className="btn sm" disabled={idx <= 0} onClick={() => commit("Mover página", (d) => moveBookPage(d, page.id, idx - 1))}>← Antes</button>
        <button className="btn sm" disabled={idx >= pages.length - 1} data-testid="page-later" onClick={() => commit("Mover página", (d) => moveBookPage(d, page.id, idx + 1))}>Después →</button>
      </div>
      <label className="ct-field"><span>Maestra</span>
        <select value={own === undefined ? "__def" : own ?? ""} aria-label="Maestra de esta página" data-testid="page-master" onChange={(e) => { const v = e.target.value; commit("Maestra de la página", (d) => setPageMaster(d, page.id, v === "__def" ? undefined : v === "" ? null : v)); }}>
          <option value="__def">Predeterminada</option><option value="">Ninguna</option>
          {masters.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select></label>
      <label className="ct-field"><span>Empezar a numerar en</span><NumberInput min={0} max={9999} value={book.startNumber} onValue={(n) => commit("Primer número de página", (d) => setStartNumber(d, n))} /></label>
    </Section>
  );
}

function TextSection({ doc, page }: { doc: StudioDocument; page: Artboard }) {
  const commit = useApp((s) => s.commit); const preview = useApp((s) => s.preview); const endPreview = useApp((s) => s.endPreview);
  const styles = paragraphStylesOf(doc);
  // Un texto largo sin marco se sale de la página y sigue siendo de ella: cuenta donde empieza.
  const inside = new Set(layersInArtboard(doc, page).map((l) => l.id));
  const starts = (l: Layer) => l.x >= page.x && l.x < page.x + page.width && l.y >= page.y && l.y < page.y + page.height;
  const texts = doc.layers.filter((l): l is TextLayer => l.kind === "text" && !l.groupId && (inside.has(l.id) || starts(l))).sort((a, b) => a.y - b.y || a.x - b.x);
  const ui = useContent();
  /** El marco llena la página desde donde está y el resto del texto pasa a la misma posición de la siguiente (se crea si falta). */
  const flowToNextPage = (l: TextLayer, from: Artboard) => {
    let pageId = from.id;
    commit("Seguir en la página siguiente", (d) => {
      const pages = bookPages(d); const i = pages.findIndex((p) => p.id === from.id);
      let next = d, target = pages[i + 1];
      if (!target) { const r = addBookPage(d); next = r.doc; target = r.page; }
      const framed = { ...next, layers: next.layers.map((x) => (x.id === l.id && x.kind === "text" && !x.boxHeight ? { ...x, boxHeight: Math.max(x.fontSize * 2, from.y + from.height - 48 - x.y) } : x)) };
      pageId = target.id;
      return linkToNewFrame(framed, l.id, (f) => ({ x: target!.x + (f.x - from.x), y: target!.y + (f.y - from.y) })).doc;
    });
    ui.set({ selectedId: pageId });
  };
  const addText = () => commit("Nuevo texto", (d) => {
    const st = styles.find((s) => /cuerpo/i.test(s.name)) ?? styles[0];
    const layer = newTextLayer({ x: page.x + 48, y: page.y + 96, text: "Escribe aquí tu texto", boxWidth: page.width - 96, name: "Texto" });
    const d2 = addLayer(d, layer, null); return st ? applyParagraphStyle(d2, [layer.id], st.id) : d2;
  });
  return (
    <Section title="Textos">
      {texts.map((l) => (
        <div key={l.id} className="ct-text" data-testid="book-text">
          <label><span>{l.name}</span>
            <StyledTextarea previewId={l.id} rows={3} value={l} aria-label={l.name} onChange={(e) => preview((d) => updateLayer(d, l.id, { text: e.target.value } as never))} onLeave={() => endPreview("Editar texto")}
              targetId={l.id} onRuns={(runs, live) => { if (live) preview((d) => updateLayer(d, l.id, { runs } as never)); else { endPreview("Editar texto"); commit("Estilo de texto", (d) => updateLayer(d, l.id, { runs } as never)); } }} onRunsEnd={() => endPreview("Estilo de texto")} /></label>
          <div className="ct-text-tools">
            <select aria-label={`Estilo de ${l.name}`} data-testid="text-style" value={l.styleId ?? ""} onChange={(e) => { const v = e.target.value; commit("Estilo de párrafo", (d) => (v ? applyParagraphStyle(d, [l.id], v) : detachParagraphStyle(d, [l.id]))); }}>
              <option value="">Sin estilo</option>{styles.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <button className="btn sm" title="Guardar este aspecto como estilo" onClick={() => commit("Crear estilo", (d) => styleFromLayer(d, l.id, `Estilo ${styles.length + 1}`).doc)}>Crear estilo</button>
            {l.boxWidth && !l.nextFrame ? <button className="btn sm" data-testid="book-flow-page" title="El texto que no quepa sigue en la página siguiente" onClick={() => flowToNextPage(l, page)}>Seguir en la página siguiente</button> : null}
          </div>
        </div>
      ))}
      <button className="btn ct-wide" data-testid="text-add" onClick={addText}><Icon name="text" size={14} /> Añadir texto</button>
    </Section>
  );
}

function TableEditor({ t, onChange, onRemove }: { t: TableSpec; onChange(next: TableSpec, live?: boolean): void; onRemove(): void }) {
  const [paste, setPaste] = useState("");
  const [sel, setSel] = useState<[number, number]>([0, 0]);
  const at = mergeAt(t, sel[0], sel[1]);
  const [sr, sc] = at ? [at.r, at.c] : sel;
  const rows = t.cells.length, cols = t.colW.length;
  const resize = (r: number, c: number) => {
    r = Math.max(1, Math.min(60, r)); c = Math.max(1, Math.min(12, c));
    const total = t.colW.reduce((a, b) => a + b, 0); const w = Math.max(20, Math.floor(total / c));
    onChange({ ...t, colW: Array.from({ length: c }, () => w), cells: Array.from({ length: r }, (_, i) => Array.from({ length: c }, (_, j) => t.cells[i]?.[j] ?? "")) });
  };
  return (
    <div className="book-table" data-testid="table-editor">
      <div className="grid2">
        <label className="opt">Filas<NumberInput min={1} max={60} data-testid="table-rows" value={rows} onValue={(n) => resize(Math.round(n), cols)} /></label>
        <label className="opt">Columnas<NumberInput min={1} max={12} data-testid="table-cols" value={cols} onValue={(n) => resize(rows, Math.round(n))} /></label>
      </div>
      <div className="book-grid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(60px, 1fr))` }}>
        {t.cells.map((row, i) => row.map((v, j) => {
          const m = mergeAt(t, i, j);
          if (m && (m.r !== i || m.c !== j)) return null;
          return (
          <input key={`${i}-${j}`} value={v} aria-label={`Celda ${i + 1}, ${j + 1}`} data-testid="table-cell" className={t.header && i === 0 ? "head" : ""}
            style={{ gridColumn: `${j + 1} / span ${m?.cs ?? 1}`, gridRow: `${i + 1} / span ${m?.rs ?? 1}` }} onFocus={() => setSel([i, j])}
            onChange={(e) => onChange({ ...t, cells: t.cells.map((r, ri) => (ri === i ? r.map((c, ci) => (ci === j ? e.target.value : c)) : r)) })} />
          );
        }))}
      </div>
      <div className="btn-row">
        <button className="btn sm" data-testid="table-merge-right" disabled={sc + (at?.cs ?? 1) >= cols} onClick={() => onChange(mergeCells(t, sr, sc, "right"))} title="Combina la celda elegida con la de su derecha">Combinar →</button>
        <button className="btn sm" data-testid="table-merge-down" disabled={sr + (at?.rs ?? 1) >= rows} onClick={() => onChange(mergeCells(t, sr, sc, "down"))} title="Combina la celda elegida con la de abajo">Combinar ↓</button>
        <button className="btn sm" data-testid="table-split" disabled={!at} onClick={() => onChange(splitCell(t, sr, sc))}>Separar</button>
      </div>
      <label className="ct-check"><input type="checkbox" checked={t.header} onChange={(e) => onChange({ ...t, header: e.target.checked })} /><span>Primera fila de encabezado</span></label>
      <label className="ct-check"><input type="checkbox" checked={t.zebra} onChange={(e) => onChange({ ...t, zebra: e.target.checked })} /><span>Filas alternas</span></label>
      <div className="grid2">
        <label className="opt">Alto de fila<NumberInput min={16} max={400} value={t.rowH} onValue={(rowH) => onChange({ ...t, rowH })} /></label>
        <label className="opt">Texto<NumberInput min={6} max={200} value={t.fontSize} onValue={(fontSize) => onChange({ ...t, fontSize })} /></label>
      </div>
      <div className="ct-field"><span>Encabezado</span><ColorControl label="Color del encabezado" value={colorOk(t.headerFill)} onChange={(c) => onChange({ ...t, headerFill: c }, true)} onCommit={() => useApp.getState().endPreview("Editar tabla")} /></div>
      <textarea rows={2} placeholder="Pega aquí filas de una hoja de cálculo" aria-label="Pegar datos de hoja de cálculo" value={paste} onChange={(e) => setPaste(e.target.value)} />
      <div className="btn-row">
        <button className="btn sm" disabled={!paste.trim()} data-testid="table-paste" onClick={() => { const cells = parseTableText(paste); if (!cells.length) return; const c = Math.max(...cells.map((r) => r.length)); const total = t.colW.reduce((a, b) => a + b, 0);
          onChange({ ...t, cells: cells.map((r) => Array.from({ length: c }, (_, j) => r[j] ?? "")), colW: Array.from({ length: c }, () => Math.max(20, Math.floor(total / c))) }); setPaste(""); }}>Usar datos pegados</button>
        <button className="btn sm" onClick={onRemove} data-testid="table-remove"><Icon name="trash" size={14} /> Quitar tabla</button>
      </div>
    </div>
  );
}

function TableSection({ doc, page }: { doc: StudioDocument; page: Artboard }) {
  const commit = useApp((s) => s.commit);
  const tables = tablesOf(doc).filter((t) => t.artboardId === page.id);
  return (
    <Section title="Tablas">
      {tables.map((t) => <TableEditor key={t.id} t={t} onChange={(n, live) => (live ? useApp.getState().preview((d) => upsertTable(d, n)) : commit("Editar tabla", (d) => upsertTable(d, n)))} onRemove={() => commit("Quitar tabla", (d) => removeTable(d, t.id))} />)}
      <button className="btn ct-wide" data-testid="table-add" onClick={() => commit("Nueva tabla", (d) => upsertTable(d, newTable(d, page.id)))}><Icon name="grid" size={14} /> Insertar tabla</button>
    </Section>
  );
}

export function BookRight() {
  const sel = usePage(); const pages = sel ? bookPages(sel.doc) : [];
  const [busy, setBusy] = useState(false); const [scope, setScope] = useState<"todas" | "esta">("todas");
  if (!sel) return null;
  const { doc, page } = sel;
  const run = async () => { setBusy(true); try { await exportBookPdf(scope === "todas" ? undefined : [page.id]); } finally { setBusy(false); } };
  return (
    <aside className="sidepanel ct-right" aria-label="Ajustes del documento"><PanelPin side="right" />
      <PageSection doc={doc} page={page} />
      <TextSection doc={doc} page={page} />
      <TableSection doc={doc} page={page} />
      <Section title="Exportar PDF">
        <div className="seg sm" role="group" aria-label="Qué exportar">
          <button className={scope === "todas" ? "on" : ""} onClick={() => setScope("todas")}>Todas ({pages.length})</button>
          <button className={scope === "esta" ? "on" : ""} onClick={() => setScope("esta")}>Esta página</button>
        </div>
        <p className="hint small">Un solo PDF con una página por mesa, con las maestras y los números ya puestos. El texto queda como texto real.</p>
        <button className="btn primary ct-wide" disabled={busy} onClick={run} data-testid="book-export-pdf"><Icon name="download" size={16} />{busy ? "Exportando…" : "Exportar PDF"}</button>
      </Section>
    </aside>
  );
}
