import { useState } from "react";
import { useFigma } from "../figmaStore";
import { runningInTauri } from "../platform";
import { useApp } from "../store";
import { Shell } from "./WarpDialogs";

/** Importar un archivo de Figma al espacio UI / Web (ADR 0133). */
export function FigmaDialog() {
  return useFigma((s) => s.open) ? <Body /> : null;
}

function Body() {
  const { hasToken, busy, error, result } = useFigma();
  const hasDoc = useApp((s) => !!s.doc);
  const [token, setToken] = useState("");
  const [address, setAddress] = useState("");
  const close = () => useFigma.getState().show(false);
  const installed = runningInTauri();

  const start = async () => {
    if (!installed || busy) return;
    if (!hasToken) {
      if (!token.trim() || !(await useFigma.getState().saveToken(token.trim()))) return;
      setToken("");
    }
    await useFigma.getState().run(address);
  };

  return (
    <Shell title="Importar de Figma" id="figma-title" okLabel={result ? "Listo" : "Importar"} onCancel={close} onOk={result ? close : () => void start()}>
      <div className="photo-fields" data-testid="figma-dialog">
        {!installed && <p className="hint">Importar de Figma funciona en la app instalada (Mac, Windows y tablet).</p>}
        {installed && !result && <>
          {!hasDoc && <p className="hint">Abre o crea un proyecto para importar en él.</p>}
          <label className="opt" style={{ display: "grid", justifyContent: "stretch", whiteSpace: "normal" }}>Dirección del archivo
            <input type="url" data-testid="figma-address" value={address} placeholder="https://www.figma.com/design/…" autoComplete="off" spellCheck={false} disabled={!!busy}
              onChange={(e) => setAddress(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void start(); }} />
          </label>
          {hasToken === false && <>
            <label className="opt" style={{ display: "grid", justifyContent: "stretch", whiteSpace: "normal" }}>Tu llave personal de Figma
              <input type="password" data-testid="figma-token" value={token} autoComplete="off" spellCheck={false} disabled={!!busy}
                onChange={(e) => setToken(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void start(); }} />
            </label>
            <p className="hint">En Figma: menú de tu cuenta, Settings, Security, Personal access tokens, Generate new token. Marca solo «File content: Read only». La llave se guarda en el almacén seguro de este equipo, nunca en el proyecto.</p>
          </>}
          {hasToken && <p className="hint" data-testid="figma-token-saved">Tu llave está guardada en este equipo. <button className="btn sm" disabled={!!busy} onClick={() => void useFigma.getState().forgetToken()} data-testid="figma-forget">Olvidar llave</button></p>}
          <p className="hint">Entran páginas, marcos, auto layout, textos, estilos, componentes e imágenes. Se agregan como páginas nuevas; no se toca lo que ya tienes.</p>
        </>}
        {busy && <p role="status" data-testid="figma-busy">{busy}</p>}
        {error && <p role="alert" data-testid="figma-error" style={{ color: "var(--danger)" }}>{error}</p>}
        {result && <Summary />}
      </div>
    </Shell>
  );
}

function Summary() {
  const r = useFigma((s) => s.result)!;
  const c = r.counts;
  const n = (v: number, one: string, many: string) => `${v} ${v === 1 ? one : many}`;
  return (
    <div data-testid="figma-summary">
      <p role="status"><b>Importado:</b> {n(c.pages, "página", "páginas")}, {n(c.layers, "capa", "capas")}, {n(c.components, "componente", "componentes")}, {n(c.instances, "instancia", "instancias")}, {n(c.styles, "estilo", "estilos")} y {n(c.images, "imagen", "imágenes")}.</p>
      {r.fonts.length > 0 && <p className="hint" data-testid="figma-fonts">Tipografías que usa: {r.fonts.join(", ")}. Si alguna no está instalada en este equipo, se verá con Inter.</p>}
      {r.notices.length > 0 ? <>
        <p><b>Lo que no se pudo traducir igual</b></p>
        <ul data-testid="figma-notices" style={{ maxHeight: "30vh", overflow: "auto", paddingLeft: 18 }}>
          {r.notices.map((w) => <li key={w.text}>{w.text}{w.examples.length > 0 && <span className="hint"> ({w.count > 1 ? `${w.count} veces; ` : ""}{w.examples.join(", ")})</span>}</li>)}
        </ul>
      </> : <p className="hint">Todo se tradujo sin avisos.</p>}
      <p className="hint">Puedes revertirlo con Deshacer.</p>
    </div>
  );
}
