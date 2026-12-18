import { useEffect, useRef, useState } from "react";
import { getLayer } from "@estudio/document";
import { useApp } from "../store";
import { useAi, MODE_OP, type AiMode } from "../ai/aiStore";
import { PROVIDERS, getProvider } from "../ai/providers";
import { modelFor } from "../ai/settings";
import { isDesktop } from "../ai/transport";
import { Icon } from "./Icon";

const MODES: { id: AiMode; label: string; hint: string; ph?: string }[] = [
  { id: "generate", label: "Crear", hint: "Crea una imagen nueva a partir de una descripción. Se añade como capa.", ph: "Ej.: una taza de café sobre una mesa de madera, luz de mañana, fotografía" },
  { id: "fill", label: "Rellenar", hint: "Rellena o cambia lo que hay dentro de tu selección. Hazla en Foto con la herramienta de selección.", ph: "Qué debe aparecer (déjalo vacío para completar de forma natural)" },
  { id: "expand", label: "Expandir", hint: "Amplía el lienzo y deja que la IA continúe la imagen hacia los lados que elijas.", ph: "Opcional: qué debe haber en la zona nueva" },
  { id: "background", label: "Quitar fondo", hint: "Quita el fondo de la capa de imagen seleccionada y deja el sujeto con transparencia." },
  { id: "variations", label: "Variaciones", hint: "Crea versiones distintas de la capa seleccionada (o de todo el lienzo).", ph: "Opcional: qué cambiar o conservar" },
];

function Connect({ provider }: { provider: string }) {
  const p = getProvider(provider);
  const connect = useAi((s) => s.connect);
  const [key, setKey] = useState(""); const [busy, setBusy] = useState(false); const [copied, setCopied] = useState(false);
  const err = useAi((s) => s.error);
  return (
    <div className="ai-connect" data-testid="ai-connect">
      <p className="ai-lead"><b>Conecta tu cuenta de {p.label}.</b> Usas tu propia llave: tú controlas el gasto y nada pasa por servidores nuestros.</p>
      <ol className="ai-steps">{p.keySteps.map((s) => <li key={s}>{s}</li>)}</ol>
      <div className="ai-link">
        <code>{p.keyUrl}</code>
        <button className="btn sm" onClick={() => { void navigator.clipboard?.writeText(p.keyUrl); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? "Copiado" : "Copiar enlace"}</button>
      </div>
      <form className="ai-keyrow" onSubmit={async (e) => { e.preventDefault(); setBusy(true); try { await connect(provider, key); setKey(""); } catch { /* el error ya se muestra */ } setBusy(false); }}>
        <input type="password" autoComplete="off" spellCheck={false} aria-label={`Llave de ${p.label}`} data-testid="ai-key" placeholder={p.keyPlaceholder} value={key} onChange={(e) => setKey(e.target.value)} />
        <button className="btn primary" disabled={busy || key.trim().length < 8} data-testid="ai-key-save">{isDesktop() ? "Guardar en el llavero" : "Usar en esta sesión"}</button>
      </form>
      <p className="ai-note">{isDesktop() ? "La llave se guarda en el llavero de tu sistema (Keychain en Mac, Administrador de credenciales en Windows). Nunca va dentro del proyecto." : "En el navegador la llave solo vive en esta pestaña y se pierde al cerrarla. En la app de escritorio se guarda en el llavero del sistema."}</p>
      {err && <div className="ai-error" role="alert">{err}</div>}
    </div>
  );
}

function Settings() {
  const { settings, setSettings, keyReady, disconnect } = useAi();
  const p = getProvider(settings.provider);
  const ready = keyReady[p.id];
  return (
    <div className="ai-settings" data-testid="ai-settings">
      <div className="ai-providers" role="radiogroup" aria-label="Proveedor">
        {PROVIDERS.map((q) => (
          <button key={q.id} role="radio" aria-checked={q.id === p.id} className={"ai-provider" + (q.id === p.id ? " on" : "")} onClick={() => setSettings({ provider: q.id })} data-testid={`ai-provider-${q.id}`}>
            <b>{q.label}{q.id === PROVIDERS[0].id ? " · recomendado" : ""}</b><small>{q.blurb}</small>
          </button>
        ))}
      </div>
      {ready ? (
        <div className="ai-status"><Icon name="check" size={16} /> <span>Conectado a {p.label}</span>
          <button className="btn sm" onClick={() => void disconnect(p.id)} data-testid="ai-key-clear">Quitar llave</button></div>
      ) : <Connect provider={p.id} />}
      <label className="ai-field"><span>Modelo</span>
        <input value={modelFor(settings, p.id)} spellCheck={false} data-testid="ai-model" onChange={(e) => setSettings({ models: { ...settings.models, [p.id]: e.target.value.trim() } })} />
        <small>Cambia el modelo si el proveedor lanza uno nuevo; no hace falta actualizar la app.</small></label>
      <label className="ai-field"><span>Calidad (solo {PROVIDERS[0].label})</span>
        <select value={settings.quality} onChange={(e) => setSettings({ quality: e.target.value as typeof settings.quality })}>
          <option value="auto">Automática</option><option value="low">Rápida y barata</option><option value="medium">Media</option><option value="high">Alta (más cara)</option>
        </select></label>
    </div>
  );
}

export function AiDialog() {
  const s = useAi();
  const { doc, selection, activeLayerId, readOnly } = useApp();
  const boxRef = useRef<HTMLDivElement>(null);
  const open = s.open;
  useEffect(() => {
    if (!open) return;
    boxRef.current?.focus();
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") s.close(); };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open || !doc) return null;

  const p = getProvider(s.settings.provider);
  const ready = s.keyReady[p.id];
  const mode = MODES.find((m) => m.id === s.mode)!;
  const layer = getLayer(doc, activeLayerId);
  const rasterOk = layer?.kind === "raster" && !!layer.assetId;
  const selOk = !!selection && selection.width >= 8 && selection.height >= 8;
  const supported = p.capabilities[MODE_OP[s.mode]];
  let blocker = "";
  if (readOnly) blocker = "Este proyecto es de solo lectura.";
  else if (!supported) blocker = `${p.label} no ofrece esta función. Cámbialo en Ajustes.`;
  else if (s.mode === "fill" && !selOk) blocker = "Haz una selección en Foto (herramienta de selección) y vuelve aquí.";
  else if (s.mode === "background" && !rasterOk) blocker = "Selecciona una capa de imagen en el panel de capas.";
  const E = s.expand;
  const side = (k: keyof typeof E, label: string) => (
    <label key={k} className="ai-side"><span>{label}</span>
      <input type="number" min={0} max={2048} step={64} value={E[k]} aria-label={`Ampliar ${label.toLowerCase()} (px)`} onChange={(e) => s.set({ expand: { ...E, [k]: Math.max(0, Math.min(2048, +e.target.value || 0)) } })} /></label>
  );

  return (
    <div className="modal-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) s.close(); }}>
      <div className="modal ai-dialog" role="dialog" aria-modal="true" aria-label="Imagen con IA" tabIndex={-1} ref={boxRef} data-testid="ai-dialog">
        <div className="modal-head">
          <h2><Icon name="sparkle" size={18} /> Imagen con IA</h2>
          <div className="btn-row">
            <button className={"icon-btn" + (s.view === "settings" ? " lit" : "")} onClick={() => s.set({ view: s.view === "settings" ? "make" : "settings" })} aria-pressed={s.view === "settings"} title="Ajustes de IA" data-testid="ai-settings-btn"><Icon name="sliders" /></button>
            <button className="icon-btn" onClick={s.close} title="Cerrar (Esc)" aria-label="Cerrar"><Icon name="x" /></button>
          </div>
        </div>
        {s.view === "settings" ? <Settings /> : ready === false ? <Connect provider={p.id} /> : (
          <div className="ai-make">
            <div className="seg" role="tablist" aria-label="Qué quieres hacer">
              {MODES.map((m) => <button key={m.id} role="tab" aria-selected={s.mode === m.id} className={s.mode === m.id ? "on" : ""} onClick={() => s.set({ mode: m.id })} data-testid={`ai-mode-${m.id}`}>{m.label}</button>)}
            </div>
            <p className="ai-hint">{mode.hint}</p>
            {mode.ph !== undefined && (
              <textarea className="ai-prompt" rows={3} maxLength={4000} value={s.prompt} placeholder={mode.ph} aria-label="Descripción" data-testid="ai-prompt"
                onChange={(e) => s.set({ prompt: e.target.value })} onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === "Enter") void s.run(); }} />
            )}
            {s.mode === "expand" && <div className="ai-sides" data-testid="ai-sides">{side("top", "Arriba")}{side("left", "Izquierda")}{side("right", "Derecha")}{side("bottom", "Abajo")}<small>píxeles a ampliar por lado</small></div>}
            <div className="ai-actions">
              {s.mode !== "background" && (
                <div className="ai-count" role="group" aria-label="Cantidad de resultados"><span>Resultados</span>
                  <div className="seg sm">{[1, 2, 3, 4].map((n) => <button key={n} className={s.count === n ? "on" : ""} onClick={() => s.set({ count: n })}>{n}</button>)}</div></div>
              )}
              {s.busy
                ? <button className="btn" onClick={s.cancel} data-testid="ai-cancel">Cancelar</button>
                : <button className="btn primary" disabled={!!blocker} onClick={() => void s.run()} data-testid="ai-run"><Icon name="sparkle" size={16} /> {s.mode === "background" ? "Quitar fondo" : s.mode === "fill" ? "Rellenar" : s.mode === "expand" ? "Expandir" : s.mode === "variations" ? "Crear variaciones" : "Crear imagen"}</button>}
            </div>
            {blocker && <div className="ai-blocker" data-testid="ai-blocker">{blocker}</div>}
            {s.busy && <div className="ai-busy" role="status"><span className="ai-spin" aria-hidden /> Trabajando con {p.label}… puede tardar hasta un minuto.</div>}
            {s.error && <div className="ai-error" role="alert" data-testid="ai-error">{s.error}</div>}
            {s.results.length > 0 && (
              <div className="ai-results" data-testid="ai-results">
                {s.results.map((r, i) => (
                  <figure key={r.id} className={"ai-result" + (s.used.has(r.id) ? " used" : "")}>
                    <img src={r.url} alt={`Resultado ${i + 1}`} />
                    <button className="btn sm primary" onClick={() => s.use(i)} data-testid={`ai-use-${i}`}>{s.used.has(r.id) ? "Añadida · otra vez" : "Usar como capa"}</button>
                  </figure>
                ))}
              </div>
            )}
            <p className="ai-note">Cada imagen se cobra en tu cuenta de {p.label} (modelo {modelFor(s.settings, p.id)}). El resultado queda como capa nueva y se puede deshacer.</p>
          </div>
        )}
      </div>
    </div>
  );
}
