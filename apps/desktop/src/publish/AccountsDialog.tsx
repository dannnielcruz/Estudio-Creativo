import { useEffect, useRef, useState } from "react";
import { useApp } from "../store";
import { androidApp } from "../platform";
import { api, canPublish, expiryWarning, usePublish, type NetworkStatus, type PublishError } from "./client";
import { DISABLED_REASON, GUIDES, type Step } from "./guides";

const copy = async (text: string) => {
  try { await navigator.clipboard.writeText(text); useApp.getState().toast("Copiado", "info"); }
  catch { useApp.getState().toast("No se pudo copiar. Selecciona el texto y cópialo.", "error"); }
};

const GuideStep = ({ step }: { step: Step }) => (
  <li>
    <span>{step.text}</span>
    {step.link && (
      <span className="pub-copy"><code>{step.link}</code>
        <span className="pub-actions"><button className="btn sm" data-testid="pub-open" onClick={() => void api.open(step.link!).catch((e: Error) => useApp.getState().toast(e.message, "error"))}>Abrir</button>
        <button className="btn sm" onClick={() => void copy(step.link!)}>Copiar</button></span></span>
    )}
    {step.copy && (
      <span className="pub-copy">{step.copyLabel ? <button className="btn sm" data-testid="pub-copy-text" onClick={() => void copy(step.copy!)}>{step.copyLabel}</button>
        : <><code>{step.copy}</code><button className="btn sm" onClick={() => void copy(step.copy!)}>Copiar</button></>}</span>
    )}
  </li>
);

function Connect({ net, onDone }: { net: NetworkStatus; onDone: () => void }) {
  const [token, setToken] = useState("");
  const [pages, setPages] = useState<{ id: string; name: string }[] | null>(null);
  const [clientId, setClientId] = useState("");
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError("");
    try { await fn(); } catch (e) { setError((e as PublishError).message); } finally { setBusy(false); }
  };
  const done = async () => { setToken(""); setSecret(""); setPages(null); await usePublish.getState().refresh(); onDone(); };
  return (
    <div className="pub-form">
      {net.network !== "youtube" ? <>
        <label className="ct-area"><span>{net.network === "linkedin" ? "Token de acceso" : "Token de acceso ampliado"}</span><input type="password" autoComplete="off" spellCheck={false} data-testid="pub-fb-token" value={token} onChange={(e) => { setToken(e.target.value); setPages(null); }} /></label>
        {net.network === "linkedin" ? <button className="btn primary" data-testid="pub-li-connect" disabled={busy || !token.trim()} onClick={() => void run(async () => { await api.linkedinConnect(token); await done(); })}>{busy ? "Conectando…" : "Conectar"}</button>
          : !pages ? <button className="btn primary" data-testid="pub-fb-pages" disabled={busy || !token.trim()} onClick={() => void run(async () => setPages(await api.facebookPages(token)))}>{busy ? "Buscando…" : "Buscar mis páginas"}</button>
          : <div className="pub-pages" role="group" aria-label="Elige tu página">
            {pages.map((p) => <button key={p.id} className="btn" data-testid="pub-fb-page" disabled={busy} onClick={() => void run(async () => { await (net.network === "instagram" ? api.instagramConnect : api.facebookConnect)(token, p.id); await done(); })}>Conectar {p.name}</button>)}
          </div>}
      </> : <>
        <label className="ct-area"><span>ID de cliente</span><input type="text" autoComplete="off" spellCheck={false} data-testid="pub-yt-id" value={clientId} onChange={(e) => setClientId(e.target.value)} /></label>
        <label className="ct-area"><span>Secreto del cliente</span><input type="password" autoComplete="off" spellCheck={false} data-testid="pub-yt-secret" value={secret} onChange={(e) => setSecret(e.target.value)} /></label>
        <div className="pub-row">
          <button className="btn primary" data-testid="pub-yt-connect" disabled={busy || !clientId.trim() || !secret.trim()} onClick={() => void run(async () => { await api.youtubeConnect(clientId, secret); await done(); })}>{busy ? "Esperando al navegador…" : "Conectar"}</button>
          {busy && <button className="btn" onClick={() => void api.cancelConnect()}>Cancelar</button>}
        </div>
      </>}
      {error && <p className="cal-warn" role="alert">{error}</p>}
      <p className="hint small">{androidApp() ? "Se guarda cifrado en esta tablet." : "Se guarda en el llavero de este equipo."} No va dentro del proyecto ni sale a otro lugar que la propia red.</p>
    </div>
  );
}

function Network({ net }: { net: NetworkStatus }) {
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [reconnect, setReconnect] = useState(false);
  const guide = GUIDES[net.network];
  const warning = expiryWarning(net);
  if (!net.enabled || !guide) return (
    <div className="pub-off" data-testid="pub-disabled">
      <strong>{net.label} no está activada</strong>
      <p>{DISABLED_REASON[net.network]}</p>
      <p>Mientras tanto: en el calendario, elige la publicación y pulsa «Exportar paquete para publicar». Luego súbelo desde la app de {net.label}.</p>
    </div>
  );
  const test = async () => {
    setBusy(true); setResult(null);
    try { const c = await api.test(net.network); setResult({ ok: true, text: `La conexión funciona: ${c.name}.` }); }
    catch (e) { setResult({ ok: false, text: (e as PublishError).message }); }
    finally { setBusy(false); void usePublish.getState().refresh(); }
  };
  return (
    <>
      {warning && <p className="cal-warn" role="status" data-testid="pub-expiry">{warning}</p>}
      {net.account && (
        <div className="pub-account" data-testid="pub-account">
          <strong>Conectada: {net.account.name}</strong>
          <div className="pub-row">
            <button className="btn primary" data-testid="pub-test" disabled={busy} onClick={() => void test()}>{busy ? "Probando…" : "Probar la conexión"}</button>
            <button className="btn" onClick={() => setReconnect((v) => !v)}>Volver a conectar</button>
            <button className="btn" data-testid="pub-disconnect" onClick={() => void api.disconnect(net.network).then(() => usePublish.getState().refresh())}>Desconectar</button>
          </div>
          {result && <p className={result.ok ? "pub-ok" : "cal-warn"} role="status" data-testid="pub-test-result">{result.text}</p>}
        </div>
      )}
      {(!net.account || reconnect) && <>
        <p>{guide.intro}</p>
        <ol className="pub-steps" data-testid="pub-guide">{guide.steps.map((s) => <GuideStep key={s.text} step={s} />)}</ol>
        <Connect net={net} onDone={() => { setReconnect(false); setResult(null); }} />
      </>}
    </>
  );
}

export function AccountsDialog() {
  const current = usePublish((s) => s.accounts);
  const networks = usePublish((s) => s.networks);
  const box = useRef<HTMLDivElement>(null);
  const open = !!current;
  useEffect(() => { if (open) { box.current?.focus(); void usePublish.getState().refresh(); } }, [open]);
  if (!current) return null;
  const close = () => { void api.cancelConnect().catch(() => undefined); usePublish.getState().close(); };
  const net = networks.find((n) => n.network === current);
  return (
    <div className="modal-scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="modal pub-dialog" role="dialog" aria-modal="true" aria-labelledby="pub-acc-title" data-testid="pub-accounts" tabIndex={-1} ref={box} onKeyDown={(e) => { if (e.key === "Escape") close(); }}>
        <header className="modal-head"><h2 id="pub-acc-title">Cuentas para publicar</h2><button className="btn sm" onClick={close}>Cerrar</button></header>
        {!canPublish() ? <p>Publicar desde Estudio está disponible en la app instalada (Mac, Windows y tablet). Aquí usa el paquete para publicar.</p> : <>
          <div className="pub-nets" role="group" aria-label="Red">
            {networks.map((n) => <button key={n.network} className={"btn sm" + (n.network === current ? " primary" : "") + (n.enabled ? "" : " off")} aria-pressed={n.network === current} data-testid={`pub-net-${n.network}`} onClick={() => usePublish.getState().openAccounts(n.network)}>{n.label}{n.account ? " ✓" : ""}</button>)}
          </div>
          <div className="pub-body">{net && <Network key={net.network} net={net} />}</div>
        </>}
      </div>
    </div>
  );
}
