import { useEffect, useRef, useState } from "react";
import { beginTask } from "../busy";
import { postCaptionFile, postTitle, updateProfilePost, visiblePosts, type ProfilePost, type StudioDocument } from "@estudio/document";
import { useApp } from "../store";
import { exportPackage, postImages } from "../content/calendarActions";
import { api, expiryWarning, usePublish, type NetworkId, type Outcome, type PublishError } from "./client";

const PRIVACY = [["private", "Privado (solo tú)"], ["unlisted", "No listado (quien tenga el enlace)"], ["public", "Público"]] as const;

function markPublished(id: string) {
  useApp.getState().commit("Marcar como publicada", (d) => updateProfilePost(d, id, { status: "publicada" }));
}

function Body({ doc, post }: { doc: StudioDocument; post: ProfilePost }) {
  const networks = usePublish((s) => s.networks);
  const connected = networks.filter((n) => n.enabled && n.account);
  const [chosen, setChosen] = useState<NetworkId | null>(null);
  const net = connected.find((n) => n.network === chosen) ?? connected.find((n) => n.network === post.network) ?? connected[0];
  const [message, setMessage] = useState(() => postCaptionFile(doc, post).trim());
  const [title, setTitle] = useState(() => postTitle(doc, post).replace(/[<>]/g, "").slice(0, 100));
  const [privacy, setPrivacy] = useState<string | null>(null);
  const [kids, setKids] = useState<boolean | null>(null);
  const [video, setVideo] = useState<File | null>(null);
  const [images, setImages] = useState<{ url: string; data: Uint8Array }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<PublishError | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const needsVideo = net?.network === "youtube" || post.kind === "reel";
  // Instagram pide las imágenes desde una dirección pública: sin alojamiento, van a mano.
  const manual = net?.network === "instagram" && post.kind !== "reel";
  // YouTube empieza en privado hasta comprobar una primera subida.
  const visibility = privacy ?? (net?.first_upload ? "private" : "public");

  useEffect(() => {
    if (needsVideo) return;
    let live = true; let urls: string[] = [];
    void postImages(useApp.getState().doc!, post).then((files) => {
      const list = files.map((f) => ({ data: f.data, url: URL.createObjectURL(new Blob([f.data as BlobPart])) }));
      urls = list.map((l) => l.url);
      if (live) setImages(list); else urls.forEach((u) => URL.revokeObjectURL(u));
    }).catch((e: Error) => live && setError(e as PublishError));
    return () => { live = false; urls.forEach((u) => URL.revokeObjectURL(u)); };
  }, [post.id, needsVideo]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!net) return (
    <>
      <p>Todavía no hay ninguna cuenta conectada.</p>
      <button className="btn primary" data-testid="pub-go-accounts" onClick={() => { usePublish.getState().close(); usePublish.getState().openAccounts(); }}>Conectar una cuenta</button>
    </>
  );

  const ready = !manual && (needsVideo ? !!video : !!images?.length) && (net.network !== "youtube" || (!!title.trim() && kids !== null));
  const send = async (notThere: boolean) => {
    setBusy(true); setError(null);
    const end = beginTask("una publicación en redes"); // reiniciar a media subida la cortaría (ADR 0066)
    try {
      const staged = needsVideo
        ? { video: await api.stage(new Uint8Array(await video!.arrayBuffer())), images: [] as string[] }
        : { video: null, images: [] as string[] };
      if (!needsVideo) for (const i of images!) staged.images.push(await api.stage(i.data));
      const result = await api.send(net.network, post.id, { message, title, privacy: visibility, made_for_kids: kids, ...staged }, notThere);
      setOutcome(result);
      if (result.kind === "published") markPublished(post.id);
    } catch (e) { setError(e as PublishError); }
    finally { end(); setBusy(false); void usePublish.getState().refresh(); }
  };

  if (outcome?.kind === "published") return (
    <div className="pub-confirm" data-testid="pub-done">
      <p className="pub-ok" role="status">{outcome.already ? "Ya estaba publicada: no se envió otra vez." : `Publicada en ${net.label}.`}</p>
      {outcome.url && <p className="pub-copy"><code>{outcome.url}</code><button className="btn sm" onClick={() => void navigator.clipboard.writeText(outcome.url!)}>Copiar</button></p>}
      {!outcome.already && net.network === "youtube" && visibility === "private" && <p className="hint">Revisa en YouTube Studio que el video esté completo y en privado. Desde ahí puedes hacerlo público.</p>}
      <button className="btn primary" onClick={() => usePublish.getState().close()}>Listo</button>
    </div>
  );
  if (outcome?.kind === "unknown") return (
    <div className="pub-confirm" data-testid="pub-unknown">
      <p className="cal-warn" role="alert">{outcome.message}</p>
      <p className="hint">Mira tu cuenta de {net.label} antes de decidir. Estudio no la vuelve a enviar por su cuenta.</p>
      <div className="modal-actions">
        <button className="btn" data-testid="pub-leave" disabled={busy} onClick={() => usePublish.getState().close()}>Cerrar sin decidir</button>
        <button className="btn" data-testid="pub-not-there" disabled={busy} onClick={() => void send(true)}>Ya miré, no salió: enviar</button>
        <button className="btn" data-testid="pub-it-is-there" disabled={busy} onClick={() => { markPublished(post.id); usePublish.getState().close(); }}>Sí salió</button>
        <button className="btn primary" data-testid="pub-recheck" disabled={busy} onClick={() => void send(false)}>{busy ? "Comprobando…" : "Comprobar otra vez"}</button>
      </div>
    </div>
  );

  return (
    <div className="pub-confirm">
      {connected.length > 1 && <div className="pub-nets" role="group" aria-label="Red">
        {connected.map((n) => <button key={n.network} className={"btn sm" + (n.network === net.network ? " primary" : "")} aria-pressed={n.network === net.network} disabled={busy} data-testid={`pub-to-${n.network}`} onClick={() => { setChosen(n.network); setError(null); }}>{n.label}</button>)}
      </div>}
      <dl className="pub-summary" data-testid="pub-summary">
        <dt>Cuenta</dt><dd>{net.account!.name}</dd>
        <dt>Red</dt><dd>{net.label}{net.network === "facebook" ? " (tu página)" : ""}</dd>
        <dt>Quién la ve</dt><dd>{net.network === "youtube" ? PRIVACY.find((p) => p[0] === visibility)![1] : "Cualquier persona"}</dd>
        <dt>Cuándo</dt><dd>Ahora mismo</dd>
      </dl>
      {expiryWarning(net) && <p className="cal-warn">{expiryWarning(net)}</p>}
      {manual && <div className="pub-off" data-testid="pub-manual"><p>Instagram solo recibe imágenes desde una dirección pública. Exporta el paquete y súbelas desde la app.</p>
        <button className="btn primary" onClick={() => { usePublish.getState().close(); void exportPackage(post.id); }}>Exportar paquete para publicar</button></div>}
      {needsVideo ? (
        <div className="ct-area"><span>Video exportado desde Video (MP4)</span>
          <label className="btn pub-file">{video ? video.name : "Elegir video"}<input type="file" className="pub-file-input" accept="video/mp4,video/quicktime,video/webm" data-testid="pub-video" disabled={busy} onChange={(e) => setVideo(e.target.files?.[0] ?? null)} /></label>
        </div>
      ) : (
        <div className="pub-media" data-testid="pub-media">
          {images ? images.map((i, n) => <img key={i.url} src={i.url} alt={`Imagen ${n + 1} de ${images.length}`} />) : <p className="hint">Preparando las imágenes…</p>}
        </div>
      )}
      {net.network === "youtube" && <>
        <label className="ct-area"><span>Título</span><input type="text" maxLength={100} value={title} data-testid="pub-title" disabled={busy} onChange={(e) => setTitle(e.target.value.replace(/[<>]/g, ""))} /></label>
        <label className="ct-area"><span>Quién puede verlo</span><select value={visibility} data-testid="pub-privacy" disabled={busy} onChange={(e) => setPrivacy(e.target.value)}>{PRIVACY.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        {net.first_upload && <p className="hint small">Tu primera subida va en privado para que compruebes cómo quedó.</p>}
        <div className="pub-kids">
          <span id="pub-kids-q">¿Es contenido para niños? YouTube obliga a responder.</span>
          <div className="pub-row" role="radiogroup" aria-labelledby="pub-kids-q">
            {([[false, "No", "pub-kids-no"], [true, "Sí", "pub-kids-yes"]] as const).map(([v, label, id]) => <button key={id} role="radio" aria-checked={kids === v} className={"btn pub-choice" + (kids === v ? " primary" : "")} disabled={busy} data-testid={id} onClick={() => setKids(v)}>{label}</button>)}
          </div>
        </div>
      </>}
      <label className="ct-area"><span>Texto</span><textarea rows={4} maxLength={2200} value={message} data-testid="pub-message" disabled={busy} onChange={(e) => setMessage(e.target.value)} /></label>
      {error && <p className="cal-warn" role="alert" data-testid="pub-error">{error.message} {error.reauth && <button className="btn sm" onClick={() => { usePublish.getState().close(); usePublish.getState().openAccounts(net.network); }}>Reconectar</button>}</p>}
      <div className="modal-actions">
        <button className="btn" disabled={busy} onClick={() => usePublish.getState().close()}>Cancelar</button>
        <button className="btn primary" data-testid="pub-send" disabled={busy || !ready} onClick={() => void send(false)}>{busy ? "Publicando… no cierres Estudio" : `Publicar en ${net.label}`}</button>
      </div>
    </div>
  );
}

export function ConfirmDialog() {
  const id = usePublish((s) => s.confirm);
  const doc = useApp((s) => s.doc);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (id) { box.current?.focus(); void usePublish.getState().refresh(); } }, [id]);
  const post = id && doc ? visiblePosts(doc).find((p) => p.id === id) : undefined;
  if (!doc || !post) return null;
  return (
    <div className="modal-scrim">
      <div className="modal pub-dialog" role="dialog" aria-modal="true" aria-labelledby="pub-title-h" data-testid="pub-confirm" tabIndex={-1} ref={box}>
        <header className="modal-head"><h2 id="pub-title-h">Revisa antes de publicar</h2></header>
        <div className="pub-body"><Body key={post.id} doc={doc} post={post} /></div>
      </div>
    </div>
  );
}
