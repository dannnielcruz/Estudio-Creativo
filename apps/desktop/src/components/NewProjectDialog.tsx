import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PRESET_GROUPS } from "@estudio/document";
import { useApp } from "../store";
import { WORKSPACES, type WorkspaceId } from "../workspaces";
import { setDocColorMode } from "../colorMode";
import { Icon } from "./Icon";
import { ColorControl } from "../color";

/** Calidad = multiplicador de píxeles sobre el tamaño elegido (no cambia el modelo del documento). */
const QUALITY = [
  { id: 1, label: "Estándar", hint: "1×" },
  { id: 2, label: "Alta", hint: "2×" },
  { id: 4, label: "Máxima", hint: "4×" },
] as const;
const MAX = 16384;
const clamp = (n: number) => Math.max(1, Math.min(MAX, Math.round(n) || 1));

/** Nuevo proyecto: espacio, tamaño (rápido según el espacio o personalizado), calidad y ajustes profesionales. */
export function NewProjectDialog({ initial, onClose }: { initial?: WorkspaceId; onClose(): void }) {
  const newProject = useApp((s) => s.newProject);
  const [ws, setWs] = useState<WorkspaceId>(initial ?? "foto");
  const info = WORKSPACES.find((w) => w.id === ws)!;
  const [group, setGroup] = useState<string>(info.presetGroup);
  const [presetId, setPresetId] = useState<string | null>(info.presetId);
  const [custom, setCustom] = useState({ w: 1920, h: 1080 });
  const [quality, setQuality] = useState<number>(1);
  const [pro, setPro] = useState(false);
  const [name, setName] = useState("");
  const [bg, setBg] = useState<"white" | "transparent" | "color">("white");
  const [bgColor, setBgColor] = useState("#ffffff");
  const [cmyk, setCmyk] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.focus(); }, []);

  const pick = (id: WorkspaceId) => {
    const w = WORKSPACES.find((x) => x.id === id)!;
    setWs(id); setGroup(w.presetGroup); setPresetId(w.presetId);
  };
  const g = PRESET_GROUPS.find((x) => x.id === group)!;
  const preset = useMemo(() => PRESET_GROUPS.flatMap((x) => x.presets).find((p) => p.id === presetId) ?? null, [presetId]);
  const base = preset ? { w: preset.width, h: preset.height } : custom;
  const out = { w: clamp(base.w * quality), h: clamp(base.h * quality) };
  const tooBig = base.w * quality > MAX || base.h * quality > MAX;

  const create = () => {
    const label = name.trim() || (preset ? preset.name : "Sin título");
    const background = bg === "transparent" ? null : bg === "color" ? bgColor : "#ffffff";
    newProject({ name: label, width: out.w, height: out.h, background }, ws);
    if (cmyk) setDocColorMode("cmyk");
    onClose();
  };

  return createPortal(
    <div className="modal-scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal newproj" role="dialog" aria-modal="true" aria-labelledby="newproj-title" data-testid="new-project" tabIndex={-1} ref={box}
        onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
        <header className="modal-head"><h2 id="newproj-title">Crear proyecto</h2></header>
        <div className="newproj-body">
          <section className="np-win">
            <h3>Modo de trabajo</h3>
            <div className="np-modes" role="radiogroup" aria-label="Modo de trabajo">
              {WORKSPACES.map((w) => (
                <button key={w.id} role="radio" aria-checked={ws === w.id} className={"np-mode" + (ws === w.id ? " on" : "")} data-testid={`np-mode-${w.id}`}
                  style={{ ["--ws" as string]: `var(--ws-${w.id})` }} onClick={() => pick(w.id)}>
                  <Icon name={w.icon} size={16} /> {w.label}
                </button>
              ))}
            </div>
          </section>

          <section className="np-win">
            <h3>Tamaño del lienzo</h3>
            <div className="seg sm" role="tablist" aria-label="Tamaños rápidos">
              {PRESET_GROUPS.map((p) => (
                <button key={p.id} role="tab" aria-selected={group === p.id} className={group === p.id ? "on" : ""} onClick={() => { setGroup(p.id); setPresetId(null); setCustom({ w: base.w, h: base.h }); }}>{p.label}</button>
              ))}
            </div>
            <div className="np-sizes">
              {g.presets.map((p) => (
                <button key={p.id} className={"np-size" + (presetId === p.id ? " on" : "")} aria-pressed={presetId === p.id} data-testid={`np-size-${p.id}`} onClick={() => setPresetId(p.id)}>
                  <strong>{p.name}</strong><small>{p.width} × {p.height}{p.note ? ` · ${p.note}` : ""}</small>
                </button>
              ))}
              <div className={"np-size np-custom" + (presetId === null ? " on" : "")}>
                <strong>Personalizado</strong>
                <span className="row">
                  <input type="number" min={1} max={MAX} value={custom.w} aria-label="Ancho" data-testid="np-w" onFocus={() => setPresetId(null)} onChange={(e) => { setPresetId(null); setCustom({ ...custom, w: +e.target.value }); }} />
                  <span>×</span>
                  <input type="number" min={1} max={MAX} value={custom.h} aria-label="Alto" data-testid="np-h" onFocus={() => setPresetId(null)} onChange={(e) => { setPresetId(null); setCustom({ ...custom, h: +e.target.value }); }} />
                </span>
              </div>
            </div>
          </section>

          <section className="np-win">
            <h3>Calidad del proyecto</h3>
            <div className="seg sm" role="radiogroup" aria-label="Calidad">
              {QUALITY.map((q) => (
                <button key={q.id} role="radio" aria-checked={quality === q.id} className={quality === q.id ? "on" : ""} data-testid={`np-q-${q.id}`} onClick={() => setQuality(q.id)}>{q.label} · {q.hint}</button>
              ))}
            </div>
            <p className="hint" data-testid="np-result">Lienzo final: <b>{out.w} × {out.h} px</b>{tooBig ? " (limitado al máximo de 16 384 px)" : ""}. Más calidad = más píxeles y más memoria.</p>
          </section>

          <section className="np-win">
            <button className="np-pro-head" aria-expanded={pro} onClick={() => setPro(!pro)} data-testid="np-pro"><Icon name="chevron" size={14} /> Ajustes profesionales</button>
            {pro && (
              <div className="np-pro">
                <label className="opt">Nombre <input type="text" value={name} placeholder={preset?.name ?? "Sin título"} onChange={(e) => setName(e.target.value)} data-testid="np-name" /></label>
                <div className="opt">Fondo
                  <span className="seg sm" role="radiogroup" aria-label="Fondo">
                    {([["white", "Blanco"], ["transparent", "Transparente"], ["color", "Color"]] as const).map(([id, l]) => (
                      <button key={id} role="radio" aria-checked={bg === id} className={bg === id ? "on" : ""} onClick={() => setBg(id)} data-testid={`np-bg-${id}`}>{l}</button>
                    ))}
                  </span>
                  {bg === "color" && <ColorControl label="Color de fondo" value={bgColor} onChange={setBgColor} />}
                </div>
                <label className="opt"><input type="checkbox" checked={cmyk} onChange={(e) => setCmyk(e.target.checked)} data-testid="np-cmyk" /> Modo de color CMYK (para imprenta)</label>
                <p className="hint">Después, dentro del proyecto (Foto): el tamaño se cambia en Imagen y el modo de color en Editar. El fondo no tiene ajuste posterior todavía.</p>
              </div>
            )}
          </section>
        </div>
        <div className="modal-actions">
          <button className="btn primary" onClick={create} data-testid="np-create">Crear proyecto</button>
          <button className="btn" onClick={onClose}>Cancelar</button>
        </div>
      </div>
    </div>,
    document.querySelector(".app") ?? document.body,
  );
}
