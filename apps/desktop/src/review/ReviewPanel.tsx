import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { contentStamp, currentApprovals, visibleComments, type CommentAnchor, type ReviewComment, type ReviewReply } from "@estudio/document";
import { useApp } from "../store";
import { Icon } from "../components/Icon";
import { WORKSPACES } from "../workspaces";
import { approve, currentSpace, erase, goTo, mergeFromFile, postComment, postReply, resolve, selectedTarget, targetName, timeNow, useReview } from "./reviewStore";
import { useVector } from "../vectorStore";
import { useUi } from "../uiStore";
import "./review.css";

const when = (at: number) => new Date(at).toLocaleString("es-MX", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
/** Modos cuyo lienzo admite señalar un punto. */
const WITH_POINT = new Set(["foto", "dibujo", "vector", "ui", "video", "motion"]);

export function ReviewPanel() {
  const open = useReview((s) => s.open);
  const hasDoc = useApp((s) => !!s.doc && s.screen === "editor");
  return open && hasDoc ? <Panel /> : null;
}

function Panel() {
  const doc = useApp((s) => s.doc)!;
  const readOnly = useApp((s) => !!s.readOnly);
  const workspace = useApp((s) => s.workspace);
  const { name, filter, selected, placing, point } = useReview();
  const [ask, setAsk] = useState<{ name: string; answer(ok: boolean): void } | null>(null);
  const root = useRef<HTMLElement>(null);
  // Debajo de la barra superior, mida lo que mida (tablet, tamaño de interfaz).
  useLayoutEffect(() => {
    const place = () => { const bar = document.querySelector(".topbar"); if (bar && root.current) root.current.style.setProperty("--cm-top", `${bar.getBoundingClientRect().bottom + 6}px`); };
    place(); window.addEventListener("resize", place); return () => window.removeEventListener("resize", place);
  }, []);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key !== "Escape") return; const s = useReview.getState(); if (s.placing) useReview.setState({ placing: false }); else s.show(false); };
    window.addEventListener("keydown", esc); return () => window.removeEventListener("keydown", esc);
  }, []);
  useEffect(() => { if (selected) root.current?.querySelector(`[data-comment="${selected}"]`)?.scrollIntoView({ block: "nearest" }); }, [selected, filter]);
  const all = visibleComments(doc.review);
  const list = visibleComments(doc.review, filter);
  const nOpen = all.filter((c) => !c.resolved?.done).length;
  const named = !!name.trim();
  return (
    <aside className={"cm-panel" + (placing ? " placing" : "")} ref={root} role="dialog" aria-label="Comentarios" data-testid="review-panel">
      <header>
        <h2><Icon name="comment" size={18} /> Comentarios</h2>
        <button className="icon-btn" aria-label="Cerrar comentarios" onClick={() => useReview.getState().show(false)}><Icon name="x" /></button>
      </header>
      {placing ? (
        <div className="cm-placing" role="status">
          <span>Toca el punto del lienzo que quieres señalar.</span>
          <button className="btn sm" onClick={() => useReview.setState({ placing: false })}>Cancelar</button>
        </div>
      ) : (
        <div className="cm-body">
          <label className="cm-name">Firmas como
            <input data-testid="review-name" value={name} maxLength={80} placeholder="Tu nombre" onChange={(e) => useReview.getState().setName(e.target.value)} />
          </label>
          <Approvals named={named} readOnly={readOnly} />
          <div className="cm-tools">
            <div className="seg">
              <button className={filter === "open" ? "on" : ""} data-testid="review-open" onClick={() => useReview.setState({ filter: "open" })}>Abiertos {nOpen}</button>
              <button className={filter === "done" ? "on" : ""} data-testid="review-done" onClick={() => useReview.setState({ filter: "done" })}>Resueltos {all.length - nOpen}</button>
            </div>
            <button className="btn sm" data-testid="review-merge" disabled={readOnly} title="Trae los comentarios de otra copia de este proyecto, sin tocar el diseño"
              onClick={() => void mergeFromFile((other) => new Promise((answer) => setAsk({ name: other, answer })))}>Juntar de otra copia…</button>
          </div>
          {ask && (
            <div className="cm-ask" role="alertdialog" data-testid="review-other">
              <p>«{ask.name}» parece ser otro proyecto. ¿Juntar sus comentarios de todos modos?</p>
              <div className="row">
                <button className="btn sm primary" onClick={() => { ask.answer(true); setAsk(null); }}>Juntar</button>
                <button className="btn sm" onClick={() => { ask.answer(false); setAsk(null); }}>Cancelar</button>
              </div>
            </div>
          )}
          <ul className="cm-list">
            {!list.length && <li className="cm-empty">{filter === "open" ? "No hay comentarios abiertos." : "Aún no hay nada resuelto."}</li>}
            {list.map((c, i) => <Thread key={c.id} c={c} n={i + 1} on={c.id === selected} named={named} readOnly={readOnly} />)}
          </ul>
          {!readOnly && <Composer key={workspace} named={named} point={point} />}
        </div>
      )}
    </aside>
  );
}

function Approvals({ named, readOnly }: { named: boolean; readOnly: boolean }) {
  const doc = useApp((s) => s.doc)!;
  const name = useReview((s) => s.name).trim();
  const current = currentApprovals(doc.review);
  // La huella recorre todo el diseño: solo se calcula si hay algo con qué compararla.
  const stamp = useMemo(() => (current.length ? contentStamp(doc) : ""), [doc, current.length]);
  const mine = current.find((a) => a.author === name);
  return (
    <section className="cm-approvals" aria-label="Visto bueno">
      {current.map((a) => (
        <p key={a.id} className={"cm-approval " + a.status} data-testid="approval" data-stale={a.stamp !== stamp || undefined}>
          <Icon name={a.status === "approved" ? "check" : "history"} size={15} />
          <span><b>{a.author}</b> {a.status === "approved" ? "dio el visto bueno" : "pide cambios"} · {when(a.at)}
            {a.stamp !== stamp && <em> · el diseño cambió después</em>}</span>
        </p>
      ))}
      {!readOnly && (
        <div className="row">
          <button className="btn sm" data-testid="approve" disabled={!named} onClick={() => approve("approved")}><Icon name="check" size={14} /> Dar visto bueno</button>
          <button className="btn sm" data-testid="ask-changes" disabled={!named} onClick={() => approve("changes")}>Pedir cambios</button>
          {mine && <button className="btn sm" data-testid="approval-withdraw" onClick={() => approve("withdrawn")}>Retirar</button>}
        </div>
      )}
    </section>
  );
}

function about(a: CommentAnchor): string {
  const parts: string[] = [];
  const space = WORKSPACES.find((w) => w.id === a.space)?.label;
  if (space) parts.push(space);
  if (a.layerId) parts.push(targetName(a.layerId) ?? "capa que ya no existe");
  if (a.x !== undefined) parts.push("punto señalado");
  if (a.time !== undefined) parts.push(`segundo ${clock(a.time)}`);
  return parts.join(" · ");
}

function Message({ m, onErase, canErase }: { m: ReviewReply; onErase(): void; canErase: boolean }) {
  const [sure, setSure] = useState(false);
  return (
    <div className="cm-msg">
      <p className="cm-who"><b>{m.author}</b>{m.agent && <span className="cm-agent">Agente</span>}<small>{when(m.at)}</small></p>
      <p className={m.deleted ? "cm-text gone" : "cm-text"}>{m.deleted ? "Comentario borrado" : m.text}</p>
      {canErase && !m.deleted && (
        <button className="link" data-testid="comment-erase" onClick={() => (sure ? onErase() : setSure(true))}>{sure ? "Confirmar borrado" : "Borrar"}</button>
      )}
    </div>
  );
}

function Thread({ c, n, on, named, readOnly }: { c: ReviewComment; n: number; on: boolean; named: boolean; readOnly: boolean }) {
  const name = useReview((s) => s.name).trim();
  const [text, setText] = useState("");
  const [replying, setReplying] = useState(false);
  const send = () => { postReply(c.id, text); setText(""); setReplying(false); };
  return (
    <li className={"cm-thread" + (on ? " on" : "")} data-testid="comment" data-comment={c.id}>
      <button className="cm-about" onClick={() => goTo(c)} title="Ir a donde se escribió"><span className="cm-num">{n}</span> {about(c.anchor)}</button>
      <Message m={c} canErase={!readOnly && c.author === name} onErase={() => erase(c.id)} />
      {c.replies.map((r) => <Message key={r.id} m={r} canErase={!readOnly && r.author === name} onErase={() => erase(c.id, r.id)} />)}
      {c.resolved?.done && <p className="cm-resolved"><Icon name="check" size={13} /> Resuelto por {c.resolved.by} · {when(c.resolved.at)}</p>}
      {!readOnly && (
        <div className="row">
          <button className="btn sm" data-testid="comment-reply" disabled={!named} onClick={() => setReplying(!replying)}>Responder</button>
          <button className="btn sm" data-testid="comment-resolve" disabled={!named} onClick={() => resolve(c.id, !c.resolved?.done)}>{c.resolved?.done ? "Reabrir" : "Resolver"}</button>
        </div>
      )}
      {replying && (
        <form className="cm-reply" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <textarea data-testid="reply-text" aria-label="Respuesta" value={text} rows={2} maxLength={4000} autoFocus onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send(); }} />
          <button className="btn sm primary" data-testid="reply-send" disabled={!text.trim()}>Enviar</button>
        </form>
      )}
    </li>
  );
}

function Composer({ named, point }: { named: boolean; point: CommentAnchor | null }) {
  const [text, setText] = useState("");
  const [onLayer, setOnLayer] = useState(false);
  const space = currentSpace();
  // Se vuelve a leer cuando cambia lo elegido en cualquiera de los modos.
  useApp((s) => s.activeLayerId); useVector((s) => s.sel); useUi((s) => s.sel);
  const target = selectedTarget();
  const send = () => {
    const anchor: CommentAnchor = point ?? { space, ...(onLayer && target ? { layerId: target.id } : {}), ...timeNow(space) };
    postComment(text, anchor); setText(""); setOnLayer(false);
  };
  return (
    <form className="cm-composer" onSubmit={(e) => { e.preventDefault(); send(); }}>
      <div className="row cm-anchor">
        {point ? (
          <button type="button" className="btn sm on" data-testid="anchor-point-clear" onClick={() => useReview.setState({ point: null })}><Icon name="pin" size={14} /> Punto señalado ✕</button>
        ) : (
          <>
            {WITH_POINT.has(space) && <button type="button" className="btn sm" data-testid="anchor-point" onClick={() => useReview.setState({ placing: true })}><Icon name="pin" size={14} /> Señalar un punto</button>}
            {target && <label className="cm-check"><input type="checkbox" data-testid="anchor-layer" checked={onLayer} onChange={(e) => setOnLayer(e.target.checked)} /> Sobre «{target.name}»</label>}
          </>
        )}
      </div>
      <textarea data-testid="comment-text" aria-label="Nuevo comentario" placeholder={named ? "Escribe un comentario…" : "Escribe tu nombre arriba para comentar"} value={text} rows={3} maxLength={4000} disabled={!named}
        onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send(); }} />
      <button className="btn primary" data-testid="comment-send" disabled={!named || !text.trim()}>Comentar</button>
    </form>
  );
}
