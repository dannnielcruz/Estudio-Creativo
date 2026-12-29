import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  DEVICES, DEVICE_KIND_LABEL, FONT_CHOICES, HARMONY_LABELS, ICON_TEMPLATES, PLATFORMS, PRESET_GROUPS, VIDEO_FPS,
  buildProject, deviceById, formatById, fpsLabel, formatsOf, isPrintable, pxToUnit, unitToPx,
  type ContentKind, type Harmony, type ProjectKind, type ProjectSpec,
} from "@estudio/document";
import { useApp } from "../store";
import { WORKSPACES, workspaceById, type WorkspaceId } from "../workspaces";
import { useContent } from "../content/contentStore";
import { pickFiles, readFileAsDataURL } from "../platform";
import { RAW_ACCEPT, isRawFile } from "../rawExt";
import { loadImage } from "../render";
import { ColorControl } from "../color";
import { gamutHex } from "../colorMode";
import { Icon } from "./Icon";
import { Background, Block, Field, Num, Segmented, SizeFields } from "./newProject/fields";
import {
  GROUPS_BY_MODE, clampSide, defaultSpec, mySpecs, presetById, presetPatch, recentSpecs, rememberSpec, removeMySpec, saveMySpec, sizeText, withContent, type SavedSpec,
} from "./newProject/spec";

/** Calidad = multiplicador de píxeles sobre el tamaño elegido (la resolución sube igual, así el tamaño impreso no cambia). */
const QUALITY = [[1, "Estándar · 1×"], [2, "Alta · 2×"], [4, "Máxima · 4×"]] as [number, string][];
const CONTENT_KINDS: [ContentKind, string][] = [["post", "Publicación"], ["carousel", "Carrusel"], ["icon", "Ícono"], ["document", "Documento"]];
const PAGE_PRESETS = [{ id: "a4", label: "A4", width: 794, height: 1123 }, { id: "letter", label: "Carta", width: 816, height: 1056 }, { id: "a5", label: "A5", width: 559, height: 794 }];

/** Nuevo proyecto: modo, preajuste y los ajustes que ese modo necesita. Todo lo que se ve aquí tiene efecto en el proyecto. */
export function NewProjectDialog({ initial, onClose }: { initial?: WorkspaceId; onClose(): void }) {
  const startProject = useApp((s) => s.startProject);
  const [spec, setSpec] = useState<ProjectSpec>(() => defaultSpec(initial ?? "foto"));
  const [presetId, setPresetId] = useState<string | null>(() => (GROUPS_BY_MODE[initial ?? "foto"].length ? workspaceById(initial ?? "foto").presetId : null));
  const [tab, setTab] = useState<string>(() => (GROUPS_BY_MODE[initial ?? "foto"].length ? workspaceById(initial ?? "foto").presetGroup : "base"));
  const [quality, setQuality] = useState(1);
  const [advanced, setAdvanced] = useState(false);
  const [mine, setMine] = useState<SavedSpec[]>(mySpecs);
  const [recent] = useState<SavedSpec[]>(recentSpecs);
  const [saving, setSaving] = useState<string | null>(null);
  const [photos, setPhotos] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.focus(); }, []);

  const ws = spec.workspace;
  const set = (patch: Partial<ProjectSpec>) => setSpec((s) => ({ ...s, ...patch }));
  const custom = (patch: Partial<ProjectSpec>) => { setPresetId(null); set(patch); };

  const pickMode = (id: ProjectKind) => {
    const w = workspaceById(id);
    setSpec((s) => ({ ...defaultSpec(id), name: s.name }));
    setPresetId(GROUPS_BY_MODE[id].length ? w.presetId : null); setTab(GROUPS_BY_MODE[id].includes(w.presetGroup) ? w.presetGroup : GROUPS_BY_MODE[id][0] ?? "base");
    setQuality(1); setPhotos([]);
  };
  const apply = (s: SavedSpec) => { setSpec((cur) => ({ ...s.spec, name: cur.name })); setPresetId(null); setQuality(1); setPhotos([]); };

  const groups = GROUPS_BY_MODE[ws];
  const group = PRESET_GROUPS.find((g) => g.id === tab && groups.includes(g.id));
  // Marca no tiene tamaño que elegir: sin columna de preajustes.
  // UI y Contenido no usan tamaños por categoría: su primera pestaña son los dispositivos o los formatos.
  const base: [string, string][] = ws === "ui" ? [["base", "Dispositivos"]] : ws === "contenido" ? [["base", "Formatos"]] : [];
  const tabs: [string, string][] = [
    ...base,
    ...groups.map((id): [string, string] => [id, PRESET_GROUPS.find((g) => g.id === id)!.label]),
    ...(recent.length ? [["recent", "Recientes"] as [string, string]] : []),
    ...(mine.length ? [["mine", "Mis preajustes"] as [string, string]] : []),
  ];
  const saved = tab === "recent" ? recent : tab === "mine" ? mine : null;

  const scalable = ws === "foto" || ws === "dibujo" || ws === "vector" || ws === "revelado" || ws === "motion" || ws === "video";
  const q = scalable ? quality : 1;
  const out = { w: clampSide(spec.width * q), h: clampSide(spec.height * q) };
  const tooBig = spec.width * q > 16384.5 || spec.height * q > 16384.5;
  const printable = isPrintable(spec);
  const doc = ws === "contenido" && spec.content.kind === "document";
  const hasSize = ws === "foto" || ws === "dibujo" || ws === "vector" || ws === "video" || ws === "motion" || ws === "contenido" || (ws === "revelado" && !photos.length);
  const units = ws === "foto" || ws === "dibujo" || ws === "vector" || ws === "revelado" || doc;

  const label = spec.name.trim() || (presetId ? presetById(presetId)?.name : undefined) || "Sin título";
  const summary = useMemo(() => {
    if (ws === "marca") return "Kit de marca: colores y tipografías";
    if (ws === "revelado" && photos.length) return `${photos.length} foto${photos.length === 1 ? "" : "s"} · el lienzo toma el tamaño de la primera`;
    const parts = [`${out.w} × ${out.h} px`];
    if (units && (spec.unit !== "px" || spec.keepDpi)) {
      const u = spec.unit === "px" ? "mm" : spec.unit;
      parts.push(`${pxToUnit(out.w, u, spec.dpi * q)} × ${pxToUnit(out.h, u, spec.dpi * q)} ${u} a ${spec.dpi * q} ppp`);
    }
    if (ws === "video" || ws === "motion") parts.push(`${fpsLabel(spec.fps)} fps`);
    if (ws === "motion") parts.push(`${spec.duration} s`);
    if (ws === "vector" && spec.artboards > 1) parts.push(`${spec.artboards} mesas`);
    if (ws === "ui" && spec.ui.screens > 1) parts.push(`${spec.ui.screens} pantallas`);
    if (ws === "contenido" && spec.content.kind === "carousel") parts.push(`${spec.content.slides} diapositivas`);
    if (doc) parts.push(`${spec.content.pages} páginas`);
    if (printable) parts.push(spec.cmyk ? "CMYK" : "RGB");
    return parts.join(" · ");
  }, [spec, q, out.w, out.h, photos.length, ws, units, printable, doc]);

  const create = async () => {
    if (busy) return;
    setBusy(true);
    let final: ProjectSpec = { ...spec, name: label, width: out.w, height: out.h, dpi: spec.dpi * q, marginPx: spec.marginPx * q, keepDpi: spec.keepDpi || (units && spec.unit !== "px") };
    if (ws === "revelado" && photos.length) {
      const first = photos.find((f) => !isRawFile(f));
      if (first) {
        try {
          const img = await loadImage(await readFileAsDataURL(first));
          final = { ...final, width: clampSide(img.naturalWidth), height: clampSide(img.naturalHeight) };
        } catch { /* la importación avisará si el archivo no se puede leer */ }
      }
    }
    const built = buildProject(final);
    rememberSpec({ ...spec, name: spec.name.trim() });
    startProject(built, ws);
    // Las guías de margen se ven junto con las reglas.
    if (built.guides?.length) useApp.getState().setShowRulers(true);
    if (final.cmyk && printable) { const s = useApp.getState(); s.setColors({ fg: gamutHex(s.fg), bg: gamutHex(s.bg) }); }
    if (ws === "contenido") {
      const c = spec.content;
      useContent.getState().set(c.kind === "icon"
        ? { tab: "iconos", iconTemplate: c.iconTemplate, iconId: built.content?.icons[0]?.id ?? null }
        : c.kind === "document" ? { tab: "documento", selectedId: null }
        : { tab: "redes", platform: formatById(c.formatId)!.platform, formatId: c.formatId, selectedId: null });
    }
    onClose();
    for (const f of photos) await useApp.getState().importImage(f);
  };

  const size = (w: number, h: number) => custom({ width: w, height: h });
  const icon = ws === "contenido" && spec.content.kind === "icon";
  const fill = (v: string | null | undefined) => set({ content: { ...spec.content, fill: v } });
  const colorSet = (
    <Field label="Modo de color" wide>
      <span className="seg sm np-seg" role="radiogroup" aria-label="Modo de color">
        <button type="button" role="radio" aria-checked={!spec.cmyk} className={spec.cmyk ? "" : "on"} onClick={() => set({ cmyk: false })} data-testid="np-rgb">RGB (pantalla)</button>
        <button type="button" role="radio" aria-checked={spec.cmyk} className={spec.cmyk ? "on" : ""} onClick={() => set({ cmyk: true })} data-testid="np-cmyk">CMYK (imprenta)</button>
      </span>
    </Field>
  );
  const resolution = (
    <Field label="Resolución">
      <Num label="Resolución en píxeles por pulgada" testid="np-dpi" value={spec.dpi} min={1} max={2400} suffix="ppp" onChange={(dpi) => {
        // Con medidas físicas se mantiene el tamaño en papel; en píxeles, se mantienen los píxeles.
        const k = spec.unit === "px" ? 1 : dpi / spec.dpi;
        set({ dpi, keepDpi: true, width: spec.width * k, height: spec.height * k });
      }} />
    </Field>
  );
  const fpsField = (list: number[]) => (
    <Field label="Fotogramas por segundo">
      <select aria-label="Fotogramas por segundo" data-testid="np-fps" value={spec.fps} onChange={(e) => set({ fps: +e.target.value })}>
        {list.map((f) => <option key={f} value={f}>{fpsLabel(f)} fps</option>)}
      </select>
    </Field>
  );

  const margin = units && spec.unit !== "px" ? spec.unit : "px";
  const hasAdvanced = scalable || printable;

  return createPortal(
    <div className="modal-scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal newproj" role="dialog" aria-modal="true" aria-labelledby="newproj-title" data-testid="new-project" tabIndex={-1} ref={box}
        onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
        <header className="modal-head np-head">
          <h2 id="newproj-title">Crear proyecto</h2>
          <div className="np-modes" role="radiogroup" aria-label="Modo de trabajo">
            {WORKSPACES.map((w) => (
              <button key={w.id} role="radio" aria-checked={ws === w.id} className={"np-mode" + (ws === w.id ? " on" : "")} data-testid={`np-mode-${w.id}`}
                style={{ ["--ws" as string]: `var(--ws-${w.id})` }} onClick={() => pickMode(w.id)}>
                <Icon name={w.icon} size={16} /> {w.label}
              </button>
            ))}
          </div>
        </header>

        <div className={"newproj-body" + (tabs.length ? "" : " single")}>
          {tabs.length > 0 && (
            <div className="np-presets">
              {tabs.length > 1 && (
                <div className="seg sm np-tabs" role="tablist" aria-label="Preajustes">
                  {tabs.map(([id, l]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} data-testid={`np-tab-${id}`} onClick={() => setTab(id)}>{l}</button>)}
                </div>
              )}
              {group && !saved && (
                <div className="np-sizes">
                  {group.presets.map((p) => (
                    <PresetCard key={p.id} testid={`np-size-${p.id}`} on={presetId === p.id} title={p.name} sub={`${p.width} × ${p.height}${p.note ? ` · ${p.note}` : ""}`} w={p.width} h={p.height}
                      onClick={() => { setPresetId(p.id); setPhotos([]); set(presetPatch(p.id)); }} />
                  ))}
                </div>
              )}
              {saved && (
                <div className="np-sizes">
                  {saved.map((s) => (
                    <div key={s.id} className="np-saved">
                      <PresetCard testid="np-saved" on={false} title={s.label} sub={`${workspaceById(s.spec.workspace).label} · ${sizeText(s.spec)}`} w={s.spec.width} h={s.spec.height} onClick={() => apply(s)} />
                      {tab === "mine" && <button className="icon-btn sm np-remove" aria-label={`Borrar ${s.label}`} title="Borrar preajuste" onClick={() => { const l = removeMySpec(s.id); setMine(l); if (!l.length) setTab(groups[0] ?? "base"); }}><Icon name="trash" size={14} /></button>}
                    </div>
                  ))}
                </div>
              )}
              {!saved && ws === "ui" && (["phone", "tablet", "desktop", "other"] as const).map((kind) => (
                <div key={kind} className="np-group">
                  <h4>{DEVICE_KIND_LABEL[kind]}</h4>
                  <div className="np-sizes">
                    {DEVICES.filter((d) => d.kind === kind && !d.legacy).map((d) => (
                      <PresetCard key={d.id} testid={`np-device-${d.id}`} on={spec.ui.deviceId === d.id} title={d.name} sub={`${d.w} × ${d.h}`} w={d.w} h={d.h}
                        onClick={() => set({ width: d.w, height: d.h, ui: { ...spec.ui, deviceId: d.id } })} />
                    ))}
                  </div>
                </div>
              ))}
              {!saved && ws === "contenido" && (spec.content.kind === "post" || spec.content.kind === "carousel") && PLATFORMS.map((pl) => {
                const list = formatsOf(pl.id).filter((f) => spec.content.kind === "post" || f.kind === "post");
                return list.length > 0 && (
                  <div key={pl.id} className="np-group">
                    <h4>{pl.label}</h4>
                    <div className="np-sizes">
                      {list.map((f) => <PresetCard key={f.id} testid={`np-format-${f.id}`} on={spec.content.formatId === f.id && spec.width === f.width && spec.height === f.height} title={f.name} sub={`${f.width} × ${f.height}`} w={f.width} h={f.height} onClick={() => setSpec((s) => withContent(s, { formatId: f.id }))} />)}
                    </div>
                  </div>
                );
              })}
              {!saved && ws === "contenido" && spec.content.kind === "icon" && (
                <div className="np-sizes">
                  {ICON_TEMPLATES.map((t) => <PresetCard key={t.id} testid={`np-icon-${t.id}`} on={spec.content.iconTemplate === t.id} title={t.name} sub={`${t.size} × ${t.size}`} w={1} h={1} onClick={() => setSpec((s) => withContent(s, { iconTemplate: t.id }))} />)}
                </div>
              )}
              {!saved && doc && (
                <div className="np-sizes">
                  {PAGE_PRESETS.map((p) => <PresetCard key={p.id} testid={`np-page-${p.id}`} on={Math.round(spec.width) === p.width && Math.round(spec.height) === p.height} title={p.label} sub={`${p.width} × ${p.height} px · 96 ppp`} w={p.width} h={p.height} onClick={() => set({ width: p.width, height: p.height })} />)}
                </div>
              )}
            </div>
          )}

          <div className="np-details">
            <label className="np-name"><span className="np-label">Nombre</span>
              <input type="text" value={spec.name} placeholder={label} onChange={(e) => set({ name: e.target.value })} data-testid="np-name" />
            </label>

            {ws === "contenido" && (
              <Block title="Qué vas a crear">
                <Field label="Tipo" wide><Segmented label="Tipo de contenido" testid="np-kind" value={spec.content.kind} options={CONTENT_KINDS} onChange={(kind) => { setSpec((s) => withContent(s, { kind })); }} /></Field>
                {spec.content.kind === "carousel" && <Field label="Diapositivas"><Num label="Diapositivas" testid="np-slides" value={spec.content.slides} min={2} max={20} onChange={(slides) => setSpec((s) => withContent(s, { slides: Math.round(slides) }))} /></Field>}
                {doc && <Field label="Páginas"><Num label="Páginas" testid="np-pages" value={spec.content.pages} min={1} max={200} onChange={(pages) => setSpec((s) => withContent(s, { pages: Math.round(pages) }))} /></Field>}
              </Block>
            )}

            {ws === "revelado" && (
              <Block title="Fotos">
                <Field label="Importar ahora" wide>
                  <button type="button" className="btn" data-testid="np-photos" onClick={async () => { const f = await pickFiles(`image/*,${RAW_ACCEPT}`, true); if (f.length) setPhotos(f); }}><Icon name="image" size={16} /> {photos.length ? `${photos.length} elegida${photos.length === 1 ? "" : "s"}` : "Elegir fotos"}</button>
                  {photos.length > 0 && <button type="button" className="btn" onClick={() => setPhotos([])}>Quitar</button>}
                </Field>
              </Block>
            )}

            {hasSize && (
              <Block title={ws === "video" || ws === "motion" ? "Imagen" : doc ? "Página" : "Tamaño"} scope={ws === "contenido" && !doc ? "Contenido" : "Todo el proyecto"}>
                {icon
                  ? <Field label="Lado (es cuadrado)"><Num label="Lado del ícono" testid="np-side" value={spec.width} min={64} max={4096} suffix="px" onChange={(v) => size(Math.round(v), Math.round(v))} /></Field>
                  : <SizeFields width={spec.width} height={spec.height} unit={units ? spec.unit : "px"} dpi={spec.dpi} units={units} onSize={size} onUnit={(unit) => set({ unit })} />}
                {units && resolution}
                {(ws === "foto" || ws === "dibujo" || ws === "vector" || ws === "motion" || doc || (ws === "contenido" && spec.content.kind === "post")) && <Background value={spec.background} onChange={(background) => set({ background: background ?? null })} />}
                {icon && <Background value={spec.content.fill} auto="De la marca" onChange={fill} />}
                {ws === "contenido" && spec.content.kind === "carousel" && <Background value={spec.content.fill} auto="De la plantilla" onChange={fill} />}
                {printable && colorSet}
              </Block>
            )}

            {ws === "vector" && (
              <Block title="Mesas de trabajo" scope="Vector">
                <Field label="Cantidad"><Num label="Mesas de trabajo" testid="np-artboards" value={spec.artboards} min={1} max={50} onChange={(v) => set({ artboards: Math.round(v) })} /></Field>
              </Block>
            )}

            {(ws === "video" || ws === "motion") && (
              <Block title={ws === "motion" ? "Animación" : "Línea de tiempo"} scope="Video y Motion">
                {fpsField(ws === "motion" ? [12, 15, ...VIDEO_FPS] : VIDEO_FPS)}
                {ws === "motion" && <Field label="Duración"><Num label="Duración en segundos" testid="np-duration" value={spec.duration} min={0.1} max={600} step={0.5} suffix="s" onChange={(duration) => set({ duration })} /></Field>}
              </Block>
            )}

            {ws === "ui" && (
              <>
                <Block title="Pantallas" scope="UI / Web">
                  <SizeFields width={spec.width} height={spec.height} unit="px" dpi={72} units={false} onUnit={() => {}} onSize={(w, h) => set({ width: w, height: h, ui: { ...spec.ui, deviceId: (() => { const d = deviceById(spec.ui.deviceId ?? undefined); return d && ((d.w === w && d.h === h) || (d.w === h && d.h === w)) ? d.id : null; })() } })} />
                  <Field label="Cuántas"><Num label="Cantidad de pantallas" testid="np-screens" value={spec.ui.screens} min={1} max={20} onChange={(v) => set({ ui: { ...spec.ui, screens: Math.round(v) } })} /></Field>
                  <Background value={spec.background} onChange={(background) => set({ background: background ?? null })} />
                </Block>
                <Block title="Retícula" scope="UI / Web">
                  <Field label="Columnas" wide><Segmented label="Columnas de la retícula" testid="np-columns" value={spec.ui.columns} options={[[0, "Sin retícula"], [4, "4"], [8, "8"], [12, "12"]]} onChange={(columns) => set({ ui: { ...spec.ui, columns } })} /></Field>
                  {spec.ui.columns > 0 && <>
                    <Field label="Separación"><Num label="Separación entre columnas" testid="np-gutter" value={spec.ui.gutter} min={0} max={200} suffix="px" onChange={(gutter) => set({ ui: { ...spec.ui, gutter } })} /></Field>
                    <Field label="Margen"><Num label="Margen de la retícula" testid="np-grid-margin" value={spec.ui.margin} min={0} max={400} suffix="px" onChange={(m) => set({ ui: { ...spec.ui, margin: m } })} /></Field>
                  </>}
                </Block>
              </>
            )}

            {ws === "marca" && (
              <Block title="Identidad" scope="Todo el proyecto">
                <Field label="Color principal"><ColorControl label="Color principal de la marca" value={spec.brand.base} onChange={(base) => set({ brand: { ...spec.brand, base } })} /></Field>
                <Field label="Armonía de la paleta"><select aria-label="Armonía de la paleta" data-testid="np-harmony" value={spec.brand.harmony} onChange={(e) => set({ brand: { ...spec.brand, harmony: e.target.value as Harmony } })}>{Object.entries(HARMONY_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
                {(["heading", "body"] as const).map((k) => (
                  <Field key={k} label={k === "heading" ? "Tipografía de títulos" : "Tipografía de texto"}>
                    <select aria-label={k === "heading" ? "Tipografía de títulos" : "Tipografía de texto"} data-testid={`np-font-${k}`} value={spec.brand[k]} onChange={(e) => set({ brand: { ...spec.brand, [k]: e.target.value } })}>{FONT_CHOICES.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}</select>
                  </Field>
                ))}
              </Block>
            )}

            {hasAdvanced && (
              <section className="np-block">
                <button type="button" className="np-pro-head" aria-expanded={advanced} onClick={() => setAdvanced(!advanced)} data-testid="np-pro"><Icon name="chevron" size={14} /> Avanzado</button>
                {advanced && (
                  <div className="np-fields">
                    {printable && <>
                      <Field label="Sangrado"><Num label="Sangrado en milímetros" testid="np-bleed" value={spec.bleedMm} min={0} max={10} step={0.5} suffix="mm" onChange={(bleedMm) => set({ bleedMm })} /></Field>
                      <Field label="Márgenes (guías)"><Num label="Márgenes" testid="np-margin" value={pxToUnit(spec.marginPx, margin, spec.dpi)} min={0} max={pxToUnit(4096, margin, spec.dpi)} step={margin === "px" || margin === "mm" ? 1 : 0.1} suffix={margin} onChange={(v) => set({ marginPx: unitToPx(v, margin, spec.dpi) })} /></Field>
                    </>}
                    {ws === "video" && <>
                      <Field label="Audio" wide>
                        <Segmented label="Frecuencia de muestreo" testid="np-rate" value={spec.sampleRate} options={[[48000, "48 kHz"], [44100, "44,1 kHz"]]} onChange={(sampleRate) => set({ sampleRate })} />
                        <Segmented label="Canales de audio" testid="np-channels" value={spec.channels} options={[[2, "Estéreo"], [1, "Mono"]]} onChange={(channels) => set({ channels })} />
                      </Field>
                    </>}
                    {scalable && !(ws === "revelado" && photos.length) && <Field label="Calidad (más píxeles)" wide><Segmented label="Calidad" testid="np-q" value={quality} options={QUALITY} onChange={(v: number) => setQuality(v)} /></Field>}
                  </div>
                )}
              </section>
            )}
          </div>
        </div>

        <footer className="np-foot">
          <p className="np-summary" data-testid="np-result">{summary}{tooBig ? " · limitado a 16 384 px por lado" : ""}</p>
          {saving === null ? (
            <button type="button" className="btn" data-testid="np-save" onClick={() => setSaving(spec.name)}><Icon name="save" size={16} /> Guardar preajuste</button>
          ) : (
            <form className="np-save-form" onSubmit={(e) => { e.preventDefault(); setMine(saveMySpec(saving, { ...spec, width: out.w, height: out.h, dpi: spec.dpi * q, marginPx: spec.marginPx * q })); setSaving(null); setTab("mine"); }}>
              <input autoFocus aria-label="Nombre del preajuste" placeholder="Nombre del preajuste" data-testid="np-save-name" value={saving} onChange={(e) => setSaving(e.target.value)} />
              <button type="submit" className="btn" data-testid="np-save-ok">Guardar</button>
            </form>
          )}
          <button className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn primary" onClick={() => void create()} disabled={busy} data-testid="np-create">Crear proyecto</button>
        </footer>
      </div>
    </div>,
    document.querySelector(".app") ?? document.body,
  );
}

function PresetCard({ title, sub, w, h, on, onClick, testid }: { title: string; sub: string; w: number; h: number; on: boolean; onClick(): void; testid: string }) {
  const k = 30 / Math.max(w, h);
  return (
    <button type="button" className={"np-size" + (on ? " on" : "")} aria-pressed={on} data-testid={testid} onClick={onClick}>
      <span className="np-shape" aria-hidden><i style={{ width: Math.max(8, w * k), height: Math.max(8, h * k) }} /></span>
      <span className="np-text"><strong>{title}</strong><small>{sub}</small></span>
    </button>
  );
}
