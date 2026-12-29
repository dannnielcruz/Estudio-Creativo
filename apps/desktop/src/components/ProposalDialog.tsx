import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { PROPOSAL_LIMITS } from "@estudio/commands";
import { renderPreview } from "../agent/preview";
import { addSigner, listSigners, proposalRequest, removeSigner, reviewProposal, type Review, type Signer } from "../agent/proposals";
import { pickFiles, androidApp } from "../platform";
import { useApp } from "../store";
import { CopyForAgent } from "./CopyForAgent";
import { Icon } from "./Icon";
import "./agents.css";

export const useProposalDialog = create<{ open: boolean; set(open: boolean): void }>((set) => ({ open: false, set: (open) => set({ open }) }));

type Accepted = Extract<Review, { ok: true }> & { before: string; image: string };

/** Revisar lo que propone un agente: ver antes y después, aplicar o descartar. Aplicar se deshace como cualquier cambio. */
export function ProposalDialog() {
  const open = useProposalDialog((s) => s.open);
  const setOpen = useProposalDialog((s) => s.set);
  const [signers, setSigners] = useState<Signer[]>([]);
  const [name, setName] = useState("");
  const [key, setKey] = useState("");
  const [review, setReview] = useState<Accepted | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copying, setCopying] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const projectId = useApp((s) => s.doc?.id);

  useEffect(() => {
    if (!open) return;
    setSigners(listSigners()); setReview(null); setError(""); setCopying(false); box.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, projectId, setOpen]);

  if (!open) return null;

  const choose = async () => {
    // Android no reconoce la extensión y dejaría el archivo en gris: allí se muestran todos.
    const [file] = await pickFiles(androidApp() ? "" : ".estudio-propuesta");
    const doc = useApp.getState().doc;
    if (!file || !doc) return;
    setBusy(true); setError(""); setReview(null);
    try {
      if (file.size > PROPOSAL_LIMITS.fileBytes) throw new Error("El archivo de propuesta supera el tamaño permitido.");
      const result = await reviewProposal(new Uint8Array(await file.arrayBuffer()), doc);
      if (!result.ok) setError(result.message);
      else {
        const picture = async (d: typeof doc) => { const p = await renderPreview(d, 0, 640); return `data:${p.mimeType};base64,${p.data}`; };
        setReview({ ...result, before: await picture(doc), image: await picture(result.after) });
      }
    } catch (e) { setError((e as Error).message || "No se pudo abrir la propuesta."); }
    setBusy(false);
  };

  const apply = async () => {
    if (!review) return;
    const app = useApp.getState();
    const signer = listSigners().find((s) => s.id === review.proposal.manifest.authorId);
    if (!app.doc || !signer) { setError("Quien firma la propuesta ya no está en la lista."); return; }
    const response = app.runAgent(proposalRequest(app.doc, review.proposal, app.agentRevision() ?? 0), { kind: "agent", id: signer.id, name: signer.name });
    if (response.status === "error") { setError(response.error.message); return; }
    app.toast("Propuesta aplicada. Puedes deshacerla.");
    setOpen(false);
  };

  return (
    <div className="modal-scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
      <div className="modal agents-dialog" role="dialog" aria-modal="true" aria-label="Propuestas de agentes" tabIndex={-1} ref={box} data-testid="proposal-dialog">
        <div className="modal-head">
          <h2>Propuestas de agentes</h2>
          <button className="icon-btn sm" aria-label="Cerrar" onClick={() => setOpen(false)}><Icon name="x" size={16} /></button>
        </div>
        <div className="agents-body">
          {copying ? <CopyForAgent onClose={() => setCopying(false)} /> : review ? (
            <section data-testid="proposal-review">
              <h3>{review.author} propone</h3>
              <ul className="agents-changes">{review.changes.map((c, i) => <li key={i}>{c}</li>)}</ul>
              <div className="agents-compare">
                <figure><img src={review.before} alt="Antes" /><figcaption>Antes</figcaption></figure>
                <figure><img src={review.image} alt="Después" /><figcaption>Después</figcaption></figure>
              </div>
              <div className="modal-actions">
                <button className="btn" onClick={() => setReview(null)}>Descartar</button>
                <button className="btn primary" onClick={() => void apply()}>Aplicar</button>
              </div>
            </section>
          ) : (
            <>
              <p className="agents-note">Una propuesta trae cambios que un agente preparó sobre una copia. Ves el resultado antes de aplicarlo y no usa internet.</p>
              <div className="agents-pair">
                <button className="btn primary" disabled={busy || !projectId || !signers.length} onClick={() => void choose()}>{busy ? "Revisando…" : "Abrir propuesta…"}</button>
                <button className="btn" disabled={!projectId} onClick={() => setCopying(true)}>Sacar una copia para un agente…</button>
              </div>
              <section>
                <h3>Agentes en los que confías</h3>
                <ul className="agents-list">
                  {signers.map((s) => (
                    <li key={s.id} data-testid="signer-row">
                      <span><b>{s.name}</b><small>Clave {s.publicKey.slice(0, 12)}…</small></span>
                      <button className="btn danger" onClick={() => { removeSigner(s.id); setSigners(listSigners()); }}>Quitar</button>
                    </li>
                  ))}
                </ul>
                <form className="agents-pair" onSubmit={(e) => {
                  e.preventDefault(); setError("");
                  void addSigner(name, key).then(() => { setSigners(listSigners()); setName(""); setKey(""); }, (x: Error) => setError(x.message));
                }}>
                  <input aria-label="Nombre del firmante" placeholder="Nombre del agente" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
                  <input aria-label="Clave de firma" placeholder="Clave de firma que te dio" value={key} onChange={(e) => setKey(e.target.value)} />
                  <button className="btn" type="submit" disabled={!name.trim() || !key.trim()}>Confiar</button>
                </form>
              </section>
            </>
          )}
          {error && <p className="agents-error" role="alert">{error}</p>}
        </div>
      </div>
    </div>
  );
}
