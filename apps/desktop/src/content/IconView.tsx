import {
  ICON_PLATFORMS, ICON_TEMPLATES, MASK_RADIUS, contentOf, createIconProject, iconFiles, iconTemplateById, removeIconProject, removeArtboardWithLayers, type Artboard, type IconProject,
  type IconTemplate, type StudioDocument,
} from "@estudio/document";
import { useApp } from "../store";
import { useVector } from "../vectorStore";
import { Section } from "../components/Panels";
import { Icon } from "../components/Icon";
import { saveFile } from "../platform";
import { ArtboardCanvas, fitBox, useBox } from "./artboardRender";
import { useContent } from "./contentStore";
import { exportIconBundle, exportSingleIcon } from "./export";
import { PanelPin } from "../touch/PanelPin";

export function useIcon(): { doc: StudioDocument; icon: IconProject; ab: Artboard; tpl: IconTemplate } | null {
  const doc = useApp((s) => s.doc); const id = useContent((s) => s.iconId);
  if (!doc) return null;
  const icons = contentOf(doc).icons; const icon = icons.find((i) => i.id === id) ?? icons[0];
  const ab = icon && doc.artboards.find((a) => a.id === icon.artboardId);
  return icon && ab ? { doc, icon, ab, tpl: iconTemplateById(icon.template) ?? ICON_TEMPLATES[0] } : null;
}

export function IconLeft() {
  const doc = useApp((s) => s.doc)!; const commit = useApp((s) => s.commit); const ui = useContent();
  const icons = contentOf(doc).icons;
  const create = (templateId: string) => {
    let id = ""; commit("Nuevo ícono", (d) => { const r = createIconProject(d, templateId, `${iconTemplateById(templateId)!.name} ${contentOf(d).icons.length + 1}`); id = r.project.id; return r.doc; });
    ui.set({ iconId: id });
  };
  return (
    <aside className="sidepanel ct-left" aria-label="Íconos"><PanelPin side="left" />
      <Section title="Nuevo ícono">
        <div className="ct-list">
          {ICON_TEMPLATES.map((t) => (
            <button key={t.id} className="ct-row ct-icon-tpl" data-testid={`icon-tpl-${t.id}`} onClick={() => create(t.id)}>
              <span className="ct-row-name">{t.name}</span><small>{t.size}×{t.size}</small>
            </button>
          ))}
        </div>
        <p className="hint small">Se crea con tus colores de marca y una cuadrícula de guías. Dibuja encima en Vector.</p>
      </Section>
      <Section title={`Íconos del proyecto (${icons.length})`}>
        {icons.length === 0 ? <p className="hint">Aún no hay íconos.</p> : (
          <div className="ct-list" role="listbox" aria-label="Íconos">
            {icons.map((i) => (
              <button key={i.id} role="option" aria-selected={i.id === (ui.iconId ?? icons[0].id)} className={"ct-row" + (i.id === (ui.iconId ?? icons[0].id) ? " on" : "")} data-testid="icon-item" onClick={() => ui.set({ iconId: i.id })}>
                <span className="ct-row-name">{i.name}</span><small>{iconTemplateById(i.template)?.name}</small>
              </button>
            ))}
          </div>
        )}
      </Section>
    </aside>
  );
}

/** Guías (keylines) sobre el ícono: coordenadas en fracciones del lado. */
function Guides({ tpl, live, keylines, mask }: { tpl: IconTemplate; live: boolean; keylines: boolean; mask: boolean }) {
  const r = MASK_RADIUS[tpl.mask];
  return (
    <svg className="ct-guides" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden data-testid="icon-guides">
      {mask && tpl.mask !== "none" && <path className="ct-mask-out" fillRule="evenodd" d={`M0 0H1V1H0Z M${r} 0H${1 - r}A${r} ${r} 0 0 1 1 ${r}V${1 - r}A${r} ${r} 0 0 1 ${1 - r} 1H${r}A${r} ${r} 0 0 1 0 ${1 - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z`} />}
      {live && <rect className="ct-live" x={(1 - tpl.live) / 2} y={(1 - tpl.live) / 2} width={tpl.live} height={tpl.live} />}
      {keylines && tpl.guides.map((g, i) => g.type === "rect"
        ? <rect key={i} className="ct-key" x={g.x} y={g.y} width={g.width} height={g.height} rx={(g.radius ?? 0)} vectorEffect="non-scaling-stroke" />
        : g.type === "circle" ? <circle key={i} className="ct-key" cx={g.cx} cy={g.cy} r={g.d / 2} vectorEffect="non-scaling-stroke" />
        : <line key={i} className="ct-key" x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2} vectorEffect="non-scaling-stroke" />)}
    </svg>
  );
}

/** Vista de píxeles reales: así se ve el ícono a cada tamaño. Los pequeños se amplían sin suavizar para ver cada píxel. */
function PixelPreview({ doc, ab, tpl, size, dark }: { doc: StudioDocument; ab: Artboard; tpl: IconTemplate; size: number; dark: boolean }) {
  const shown = size; const zoom = shown <= 32 ? 4 : 1;
  const r = MASK_RADIUS[tpl.mask] * shown * zoom;
  return (
    <figure className={"ct-px" + (dark ? " dark" : "")} data-testid="pixel-preview" data-size={size}>
      <div className="ct-px-box" style={{ width: shown * zoom, height: shown * zoom, borderRadius: r }}>
        <ArtboardCanvas doc={doc} ab={ab} width={shown * zoom} height={shown * zoom} label={`Ícono a ${size} px`} />
      </div>
      <figcaption>{size} px</figcaption>
    </figure>
  );
}

export function IconStage() {
  const sel = useIcon(); const ui = useContent();
  const [boxRef, size] = useBox<HTMLDivElement>();
  if (!sel) return (
    <div className="ct-stage" data-testid="icon-stage"><div className="ct-empty big"><Icon name="grid" size={28} /><h3>Crea tu primer ícono</h3><p>Elige una plantilla a la izquierda: ya trae la cuadrícula y los márgenes seguros de cada plataforma.</p></div></div>
  );
  const { doc, ab, tpl, icon } = sel;
  const fit = fitBox(ab.width, ab.height, Math.max(80, size.width - 48), Math.max(80, Math.min(size.height - 24, 560)), 1);
  return (
    <div className="ct-stage" data-testid="icon-stage">
      <div className="ct-stage-top">
        <strong title={icon.name}>{icon.name}</strong><small>{tpl.name}</small><span className="grow" />
        <label className="ct-switch"><input type="checkbox" checked={ui.showKeylines} onChange={(e) => ui.set({ showKeylines: e.target.checked })} data-testid="toggle-keylines" />Cuadrícula</label>
        <label className="ct-switch"><input type="checkbox" checked={ui.showLive} onChange={(e) => ui.set({ showLive: e.target.checked })} />Área segura</label>
        <label className="ct-switch"><input type="checkbox" checked={ui.showMask} onChange={(e) => ui.set({ showMask: e.target.checked })} />Máscara</label>
        <label className="ct-switch"><input type="checkbox" checked={ui.previewDark} onChange={(e) => ui.set({ previewDark: e.target.checked })} />Fondo oscuro</label>
      </div>
      <div className={"ct-stage-main" + (ui.previewDark ? " dark" : "")} ref={boxRef}>
        <div className="ct-frame icon" style={{ width: fit.width, height: fit.height }} data-testid="icon-frame">
          <ArtboardCanvas doc={doc} ab={ab} width={fit.width} height={fit.height} transparent />
          <Guides tpl={tpl} live={ui.showLive} keylines={ui.showKeylines} mask={ui.showMask} />
        </div>
      </div>
      <div className="ct-pixels" aria-label="Vista a tamaño real">
        {tpl.previewSizes.filter((s) => s <= 256).map((s) => <PixelPreview key={s} doc={doc} ab={ab} tpl={tpl} size={s} dark={ui.previewDark} />)}
      </div>
      <p className="hint small ct-note">{tpl.note}</p>
    </div>
  );
}

export function IconRight() {
  const sel = useIcon(); const ui = useContent(); const commit = useApp((s) => s.commit); const toast = useApp((s) => s.toast); const switchWorkspace = useApp((s) => s.switchWorkspace);
  if (!sel) return <aside className="sidepanel ct-right"><PanelPin side="right" /><Section title="Exportar"><p className="hint">Crea un ícono para exportarlo a iOS, Android, macOS, Windows y web.</p></Section></aside>;
  const { doc, icon, ab } = sel; const icons = contentOf(doc).icons; const on = new Set(ui.iconPlatforms);
  const save = async (blob: Blob, name: string, ext: string) => { if (await saveFile({ blob, defaultName: name, filterName: ext.toUpperCase(), extensions: [ext] })) toast(`«${name}» exportado`); };
  const wrap = async (label: string, fn: () => Promise<void>) => { ui.set({ busy: label }); try { await fn(); } catch (e) { toast((e as Error).message || "No se pudo exportar.", "error"); } finally { ui.set({ busy: null }); } };
  const total = ui.iconPlatforms.reduce((n, p) => n + iconFiles(p).length, 0);
  return (
    <aside className="sidepanel ct-right" aria-label="Exportar ícono"><PanelPin side="right" />
      <Section title="Dibujo">
        <p className="hint small">Dibuja y ajusta el ícono en Vector (formas, pluma, alineado). La cuadrícula se queda como guía y no se exporta.</p>
        <div className="btn-row"><button className="btn" data-testid="icon-edit-vector" onClick={() => { useVector.getState().setArtboard(ab.id); switchWorkspace("vector"); }}><Icon name="pen" size={16} /> Editar en Vector</button></div>
        <label className="ct-field"><span>Nombre</span>
          <input value={icon.name} aria-label="Nombre del ícono" onChange={(e) => commit("Renombrar ícono", (d) => ({ ...d, artboards: d.artboards.map((a) => (a.id === ab.id ? { ...a, name: e.target.value } : a)), content: { ...contentOf(d), icons: contentOf(d).icons.map((i) => (i.id === icon.id ? { ...i, name: e.target.value || "Ícono" } : i)) } }))} /></label>
        <button className="btn sm" onClick={() => { commit("Eliminar ícono", (d) => removeIconProject(doc.artboards.length > 1 ? removeArtboardWithLayers(d, ab.id) : d, icon.id)); ui.set({ iconId: null }); }}>Eliminar ícono</button>
      </Section>
      <Section title="Un solo archivo">
        <div className="btn-row">
          <button className="btn sm" data-testid="export-icns" disabled={!!ui.busy} onClick={() => wrap("Generando .icns", async () => { const o = await exportSingleIcon(doc, icon, "icns"); await save(o.blob, o.name, "icns"); })}>.icns</button>
          <button className="btn sm" data-testid="export-ico" disabled={!!ui.busy} onClick={() => wrap("Generando .ico", async () => { const o = await exportSingleIcon(doc, icon, "ico"); await save(o.blob, o.name, "ico"); })}>.ico</button>
          <button className="btn sm" disabled={!!ui.busy} onClick={() => wrap("Generando PNG", async () => { const o = await exportSingleIcon(doc, icon, "png"); await save(o.blob, o.name, "png"); })}>PNG</button>
          <button className="btn sm" disabled={!!ui.busy} onClick={() => wrap("Generando SVG", async () => { const o = await exportSingleIcon(doc, icon, "svg"); await save(o.blob, o.name, "svg"); })}>SVG</button>
        </div>
      </Section>
      <Section title="Conjunto por plataforma">
        {ICON_PLATFORMS.map((p) => (
          <label key={p.id} className="ct-check col"><input type="checkbox" checked={on.has(p.id)} data-testid={`icon-platform-${p.id}`} onChange={(e) => ui.set({ iconPlatforms: e.target.checked ? [...ui.iconPlatforms, p.id] : ui.iconPlatforms.filter((x) => x !== p.id) })} />
            <span>{p.label}</span><small>{p.detail}</small></label>
        ))}
        <label className="ct-check col"><input type="checkbox" checked={ui.withSprite} data-testid="icon-sprite" onChange={(e) => ui.set({ withSprite: e.target.checked })} /><span>Hoja SVG</span><small>sprite.svg con los {icons.length} íconos del proyecto{ui.iconPlatforms.includes("web") ? " y favicon.svg" : ""}</small></label>
        <button className="btn primary ct-wide" disabled={!!ui.busy || (!ui.iconPlatforms.length && !ui.withSprite)} data-testid="export-icon-bundle"
          onClick={() => wrap(`Exportando 0/${total}`, async () => {
            const b = await exportIconBundle(doc, icon, ui.iconPlatforms, { sprite: ui.withSprite, icons }, (n, t) => ui.set({ busy: `Exportando ${n}/${t}` }));
            await save(b.blob, b.name, "zip"); })}>
          <Icon name="download" size={16} />{ui.busy ?? `Exportar conjunto (${total} archivos)`}</button>
      </Section>
    </aside>
  );
}
