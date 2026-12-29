import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import {
  addProfilePost, carouselSlides, contentOf, parseHashtags, postText, profileOf, projectDrafts, setProfileText, updateProfilePost, visiblePosts, type PostKind, type ProfilePost, type StudioDocument,
} from "@estudio/document";
import { useApp } from "../store";
import { Section } from "../components/Panels";
import { Icon } from "../components/Icon";
import { ArtboardCanvas, useBox } from "./artboardRender";
import { useContent } from "./contentStore";
import { useSwipe } from "./useSwipe";
import { TILE, cover, postSource } from "./profileRender";
import { chooseAvatar, exportProfile, importPosts, movePost, moveSelectedPost, removeSelectedPost } from "./profileActions";
import { PanelPin } from "../touch/PanelPin";

export const KIND_LABEL: Record<PostKind, string> = { foto: "Foto", carrusel: "Carrusel", reel: "Reel" };
const KIND_ICON = { foto: "image", carrusel: "layers", reel: "play" } as const;

/** Una publicación recortada para llenar una caja de `width`×`height`. */
export function Media({ doc, post, width, height, label }: { doc: StudioDocument; post: ProfilePost; width: number; height: number; label: string }) {
  const s = postSource(doc, post);
  if (!s || width < 1) return null;
  const c = cover(s.width, s.height, width, height, post.fx, post.fy);
  const style = { position: "absolute" as const, left: c.x, top: c.y, width: c.width, height: c.height };
  return (
    <span className="pf-media" style={{ width, height }}>
      {"ab" in s
        ? <span style={style}><ArtboardCanvas doc={doc} ab={s.ab} width={c.width} height={c.height} label={label} /></span>
        : <img src={s.src} alt={label} style={style} draggable={false} />}
    </span>
  );
}

function Avatar({ doc, size }: { doc: StudioDocument; size: number }) {
  const p = profileOf(doc); const a = p.avatarAssetId ? doc.assets[p.avatarAssetId] : undefined;
  return <span className="pf-avatar" style={{ width: size, height: size }}>{a ? <img src={a.src} alt="Foto de perfil" /> : <span aria-hidden>{(p.name || "?").slice(0, 1).toUpperCase()}</span>}</span>;
}

/** Cuadrícula de 3 columnas. Se reordena arrastrando: con ratón o lápiz al mover; con el dedo, tras mantener pulsado. */
function Grid({ doc, posts, width }: { doc: StudioDocument; posts: ProfilePost[]; width: number }) {
  const postId = useContent((s) => s.postId); const set = useContent((s) => s.set);
  const ref = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ id: string; to: number; dx: number; dy: number } | null>(null);
  useEffect(() => {
    const tile = ref.current?.querySelector<HTMLElement>(".pf-tile.on"), screen = ref.current?.closest<HTMLElement>(".pf-screen");
    if (!tile || !screen) return;
    const t = tile.getBoundingClientRect(), s = screen.getBoundingClientRect();
    if (t.bottom > s.bottom) screen.scrollTop += t.bottom - s.bottom; else if (t.top < s.top) screen.scrollTop -= s.top - t.top;
  }, [postId, width]);
  const press = useRef<{ id: string; pointer: number; x: number; y: number; armed: boolean; timer: number } | null>(null);
  const tw = Math.floor((width - 4) / 3), th = Math.round(tw / TILE);

  // una vez levantada la casilla con el dedo, la página no debe desplazarse debajo
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const hold = (e: TouchEvent) => { if (press.current?.armed) e.preventDefault(); };
    el.addEventListener("touchmove", hold, { passive: false });
    return () => el.removeEventListener("touchmove", hold);
  }, []);
  useEffect(() => () => window.clearTimeout(press.current?.timer), []);

  const end = () => { window.clearTimeout(press.current?.timer); press.current = null; };
  const down = (id: string) => (e: RPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    const el = e.currentTarget, pointer = e.pointerId;
    const touch = e.pointerType === "touch";
    press.current = { id, pointer, x: e.clientX, y: e.clientY, armed: !touch, timer: 0 };
    if (touch) press.current.timer = window.setTimeout(() => {
      const p = press.current; if (!p) return;
      p.armed = true; el.setPointerCapture(pointer); set({ postId: id });
      setDrag({ id, to: posts.findIndex((x) => x.id === id), dx: 0, dy: 0 });
    }, 320);
  };
  const move = (e: RPointerEvent<HTMLButtonElement>) => {
    const p = press.current; if (!p || p.pointer !== e.pointerId) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (!p.armed) { if (Math.hypot(dx, dy) > 10) end(); return; }
    if (!drag && Math.hypot(dx, dy) < 6) return;
    if (!drag) e.currentTarget.setPointerCapture(e.pointerId);
    const r = ref.current!.getBoundingClientRect();
    const col = Math.max(0, Math.min(2, Math.floor((e.clientX - r.left) / (r.width / 3))));
    const row = Math.max(0, Math.floor((e.clientY - r.top) / (r.width / 3 / TILE)));
    setDrag({ id: p.id, to: Math.min(posts.length - 1, row * 3 + col), dx, dy });
  };
  const up = () => {
    const d = drag; end(); setDrag(null);
    if (d && d.to !== posts.findIndex((x) => x.id === d.id)) movePost(d.id, d.to);
  };

  return (
    <div className="pf-grid" ref={ref} data-testid="profile-grid" style={{ gridTemplateColumns: `repeat(3, ${tw}px)` }}>
      {posts.map((p, i) => (
        <button key={p.id} data-testid="grid-tile" data-kind={p.kind} aria-label={`Publicación ${i + 1}: ${KIND_LABEL[p.kind]}`} aria-pressed={p.id === postId}
          className={"pf-tile" + (p.id === postId ? " on" : "") + (drag?.id === p.id ? " dragging" : drag && drag.to === i ? " target" : "")}
          style={{ width: tw, height: th, ...(drag?.id === p.id ? { transform: `translate(${drag.dx}px, ${drag.dy}px)` } : {}) }}
          onClick={() => set({ postId: p.id })} onPointerDown={down(p.id)} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { end(); setDrag(null); }} onContextMenu={(e) => e.preventDefault()}>
          <Media doc={doc} post={p} width={tw} height={th} label={`Publicación ${i + 1}`} />
          {p.kind !== "foto" && <span className="pf-badge"><Icon name={KIND_ICON[p.kind]} size={14} /></span>}
        </button>
      ))}
    </div>
  );
}

function Header({ doc, count }: { doc: StudioDocument; count: number }) {
  const p = profileOf(doc);
  return (
    <header className="pf-head">
      <div className="pf-id">
        <Avatar doc={doc} size={68} />
        <div><strong data-testid="mock-name">{p.name || "Tu nombre"}</strong><span>@{p.handle || "usuario"}</span><span>{count} {count === 1 ? "publicación" : "publicaciones"}</span></div>
      </div>
      {p.bio && <p>{p.bio}</p>}
    </header>
  );
}

/** En el feed un carrusel se desliza, con su contador e indicadores. */
function FeedCarousel({ doc, post, width }: { doc: StudioDocument; post: ProfilePost; width: number }) {
  const car = contentOf(doc).carousels.find((c) => c.id === post.carouselId)!;
  const slides = carouselSlides(doc, car);
  const first = slides[0];
  const height = Math.round(width / Math.max(0.8, Math.min(1.91, first.width / first.height)));
  const { index, goTo, track, handlers } = useSwipe(slides.length, width);
  return (
    <div data-testid="feed-carousel">
      <div className="pf-slides" style={{ width, height }} data-testid="feed-swipe" {...handlers}>
        <div className="ct-track" ref={track}>
          {slides.map((s, i) => {
            const c = cover(s.width, s.height, width, height);
            return (
              <div key={s.id} className="pf-slide" style={{ width, height }} aria-hidden={i !== index}>
                {Math.abs(i - index) <= 1 && <span style={{ position: "absolute", left: c.x, top: c.y }}><ArtboardCanvas doc={doc} ab={s} width={c.width} height={c.height} label={car.alt?.[s.id] || `Lámina ${i + 1}`} /></span>}
              </div>
            );
          })}
        </div>
        <span className="pf-count" data-testid="feed-count">{index + 1}/{slides.length}</span>
      </div>
      <div className="pf-pips">
        {slides.map((s, i) => <button key={s.id} className={"ct-pip" + (i === index ? " on" : "")} aria-label={`Ir a la lámina ${i + 1}`} aria-current={i === index} data-clickable onClick={() => goTo(i)} />)}
      </div>
    </div>
  );
}

/** El teléfono: marco propio y genérico, con tres formas de mirar la cuenta. */
function Phone({ doc, width, height, dark }: { doc: StudioDocument; width: number; height: number; dark: boolean }) {
  const mock = useContent((s) => s.mock);
  const posts = visiblePosts(doc);
  const inner = width - 16, screenH = height - 16;
  const reels = posts.filter((p) => p.kind === "reel");
  const name = profileOf(doc).handle || "usuario";
  return (
    <div className={"pf-phone " + (dark ? "dark" : "light")} style={{ width, height }} data-testid="phone" data-mock={mock} data-dark={dark}>
      <div className="pf-screen" key={mock}>
        {mock === "perfil" && (
          <>
            <Header doc={doc} count={posts.length} />
            {posts.length ? <Grid doc={doc} posts={posts} width={inner} /> : <p className="pf-empty">Agrega publicaciones desde el panel «Agregar».</p>}
          </>
        )}
        {mock === "feed" && (
          posts.length ? posts.map((p) => {
            const s = postSource(doc, p)!;
            const { caption, hashtags } = postText(doc, p);
            const tags = parseHashtags(hashtags).join(" ");
            const ratio = Math.max(0.8, Math.min(1.91, s.width / s.height));
            return (
              <article key={p.id} className="pf-post" data-testid="feed-post">
                <div className="pf-by"><Avatar doc={doc} size={28} /><strong>{name}</strong></div>
                {p.carouselId ? <FeedCarousel doc={doc} post={p} width={inner} /> : <Media doc={doc} post={p} width={inner} height={Math.round(inner / ratio)} label={KIND_LABEL[p.kind]} />}
                {caption && <p data-testid="feed-caption">{caption}</p>}
                {tags && <p className="ct-tags">{tags}</p>}
              </article>
            );
          }) : <p className="pf-empty">Todavía no hay publicaciones.</p>
        )}
        {mock === "vertical" && (
          reels.length ? reels.map((p) => {
            const s = postSource(doc, p)!;
            const h = Math.min(screenH, Math.round((inner * s.height) / s.width));
            return (
              <article key={p.id} className="pf-reel" style={{ height: screenH }} data-testid="vertical-post">
                <Media doc={doc} post={p} width={inner} height={h >= screenH * 0.9 ? screenH : h} label="Portada del reel" />
                <div className="pf-over"><Avatar doc={doc} size={28} /><strong>{name}</strong></div>
              </article>
            );
          }) : <p className="pf-empty">Aquí se ven tus reels. Importa una portada o marca una publicación como reel.</p>
        )}
      </div>
    </div>
  );
}

const MOCKS = [["perfil", "Perfil"], ["feed", "Feed"], ["vertical", "Vertical"]] as const;

export function ProfileStage() {
  const doc = useApp((s) => s.doc)!; const ui = useContent();
  const appDark = useApp((s) => s.theme === "dark");
  const dark = ui.mockDark ?? appDark;
  const [boxRef, size] = useBox<HTMLDivElement>();
  const height = Math.max(320, Math.min(780, size.height - 16));
  const width = Math.max(260, Math.min(390, size.width - 24, Math.round(height * 0.56)));
  return (
    <div className="ct-stage" data-testid="profile-stage">
      <div className="ct-stage-top">
        <div className="seg sm" role="group" aria-label="Cómo ver la maqueta">
          {MOCKS.map(([id, label]) => <button key={id} className={ui.mock === id ? "on" : ""} aria-pressed={ui.mock === id} data-testid={`mock-${id}`} onClick={() => ui.set({ mock: id })}>{label}</button>)}
        </div>
        <span className="grow" />
        <label className="ct-switch"><input type="checkbox" checked={dark} data-testid="mock-dark" onChange={(e) => ui.set({ mockDark: e.target.checked })} />Maqueta oscura</label>
      </div>
      <div className="ct-stage-main" ref={boxRef}>{size.height > 0 && <Phone doc={doc} width={width} height={height} dark={dark} />}</div>
    </div>
  );
}

export function ProfileLeft() {
  const doc = useApp((s) => s.doc)!;
  const preview = useApp((s) => s.preview); const endPreview = useApp((s) => s.endPreview); const commit = useApp((s) => s.commit);
  const set = useContent((s) => s.set);
  const p = profileOf(doc);
  const drafts = projectDrafts(doc);
  const field = (key: "name" | "handle" | "bio", value: string) => preview((d) => setProfileText(d, { [key]: value }));
  const add = (post: Omit<ProfilePost, "id">) => { let id = ""; commit("Agregar al perfil", (d) => { const r = addProfilePost(d, post); id = r.id; return r.doc; }); set({ postId: id }); };
  return (
    <aside className="sidepanel ct-left" aria-label="Cuenta y publicaciones"><PanelPin side="left" />
      <Section title="Cuenta">
        <div className="ct-texts">
          <button className="pf-pick" data-testid="profile-avatar" onClick={() => void chooseAvatar()}><Avatar doc={doc} size={56} /><span>Cambiar foto</span></button>
          <label className="ct-area"><span>Nombre</span><input type="text" maxLength={100} value={p.name} data-testid="profile-name" onChange={(e) => field("name", e.target.value)} onBlur={() => endPreview("Nombre del perfil")} /></label>
          <label className="ct-area"><span>Usuario</span><input type="text" maxLength={60} value={p.handle} data-testid="profile-handle" onChange={(e) => field("handle", e.target.value.replace(/[@\s]/g, ""))} onBlur={() => endPreview("Usuario del perfil")} /></label>
          <label className="ct-area"><span>Biografía</span><textarea rows={3} maxLength={600} value={p.bio} data-testid="profile-bio" onChange={(e) => field("bio", e.target.value)} onBlur={() => endPreview("Biografía")} /></label>
        </div>
      </Section>
      <Section title="Agregar">
        <button className="btn primary ct-wide" data-testid="profile-import" onClick={() => void importPosts("foto")}><Icon name="upload" size={15} />Importar imágenes</button>
        <button className="btn ct-wide" data-testid="profile-import-reel" onClick={() => void importPosts("reel")}><Icon name="play" size={15} />Importar portada de reel</button>
        <h4 className="pf-sub">Borradores del proyecto</h4>
        {!drafts.length && <p className="hint small">Lo que diseñes en «Crear» aparece aquí.</p>}
        <div className="ct-list">
          {drafts.map((d) => <button key={d.key} className="ct-row" data-testid="draft" onClick={() => add({ kind: d.kind, ...d.source })}><span className="ct-row-name">{d.label}</span><small>{KIND_LABEL[d.kind]}</small><Icon name="plus" size={14} /></button>)}
        </div>
      </Section>
    </aside>
  );
}

/** Recorte de la portada en la cuadrícula: la imagen entera con la ventana que se ve; se arrastra. */
function Crop({ doc, post }: { doc: StudioDocument; post: ProfilePost }) {
  const preview = useApp((s) => s.preview); const endPreview = useApp((s) => s.endPreview);
  const drag = useRef<{ id: number; x: number; y: number; fx: number; fy: number; moved: boolean } | null>(null);
  const s = postSource(doc, post); if (!s) return null;
  const k = Math.min(200 / s.width, 260 / s.height); const w = Math.round(s.width * k), h = Math.round(s.height * k);
  const win = s.width / s.height > TILE ? { w: h * TILE, h } : { w, h: w / TILE };
  const fx = post.fx ?? 0.5, fy = post.fy ?? 0.5;
  const set = (nx: number, ny: number) => preview((d) => updateProfilePost(d, post.id, { fx: Math.max(0, Math.min(1, nx)), fy: Math.max(0, Math.min(1, ny)) }));
  const down = (e: RPointerEvent<HTMLDivElement>) => { if (e.button !== 0) return; e.currentTarget.setPointerCapture(e.pointerId); drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, fx, fy, moved: false }; };
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current; if (!d || d.id !== e.pointerId) return;
    d.moved = true;
    set(w - win.w > 1 ? d.fx + (e.clientX - d.x) / (w - win.w) : d.fx, h - win.h > 1 ? d.fy + (e.clientY - d.y) / (h - win.h) : d.fy);
  };
  const up = () => { const d = drag.current; drag.current = null; if (d?.moved) endPreview("Recorte de la portada"); };
  return (
    <div className="pf-crop" style={{ width: w, height: h }} data-testid="crop" role="slider" tabIndex={0} aria-label="Recorte en la cuadrícula" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((w - win.w > 1 ? fx : fy) * 100)}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      onKeyDown={(e) => { const dx = e.key === "ArrowLeft" ? -0.05 : e.key === "ArrowRight" ? 0.05 : 0, dy = e.key === "ArrowUp" ? -0.05 : e.key === "ArrowDown" ? 0.05 : 0; if (dx || dy) { e.preventDefault(); e.stopPropagation(); set(fx + dx, fy + dy); } }}
      onBlur={() => endPreview("Recorte de la portada")}>
      {"ab" in s ? <ArtboardCanvas doc={doc} ab={s.ab} width={w} height={h} /> : <img src={s.src} alt="" draggable={false} />}
      <span className="pf-window" style={{ left: (w - win.w) * fx, top: (h - win.h) * fy, width: win.w, height: win.h }} />
    </div>
  );
}

export function ProfileRight() {
  const doc = useApp((s) => s.doc)!; const commit = useApp((s) => s.commit);
  const ui = useContent(); const switchWorkspace = useApp((s) => s.switchWorkspace);
  const posts = visiblePosts(doc); const index = posts.findIndex((p) => p.id === ui.postId); const post = posts[index];
  const open = () => {
    const car = contentOf(doc).carousels.find((c) => c.id === post.carouselId);
    ui.set({ view: "crear", tab: "redes", selectedId: car?.slideIds[0] ?? post.artboardId ?? null });
    switchWorkspace("contenido");
  };
  return (
    <aside className="sidepanel ct-right" aria-label="Publicación del perfil"><PanelPin side="right" />
      <Section title="Publicación elegida">
        {!post ? <p className="hint">Toca una publicación de la cuadrícula. Arrástrala para cambiarla de lugar (con el dedo, mantén pulsado).</p> : (
          <div className="ct-texts" data-testid="post-detail">
            <strong>{index + 1} de {posts.length}</strong>
            <label className="ct-area"><span>Tipo</span>
              <select value={post.kind} data-testid="post-kind" onChange={(e) => commit("Tipo de publicación", (d) => updateProfilePost(d, post.id, { kind: e.target.value as PostKind }))}>
                {(Object.keys(KIND_LABEL) as PostKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
              </select></label>
            <div className="btn-row">
              <button className="btn sm" disabled={index <= 0} data-testid="post-before" onClick={() => moveSelectedPost(-1)}>← Antes</button>
              <button className="btn sm" disabled={index >= posts.length - 1} data-testid="post-after" onClick={() => moveSelectedPost(1)}>Después →</button>
              <button className="btn sm" data-testid="post-remove" onClick={removeSelectedPost}>Quitar</button>
              {!post.assetId && <button className="btn sm" onClick={open}>Editar en Crear</button>}
            </div>
            <span className="pf-label">Recorte en la cuadrícula</span>
            <Crop doc={doc} post={post} />
          </div>
        )}
      </Section>
      <Section title="Exportar">
        <p className="hint small">Una imagen con el encabezado y la cuadrícula en su orden, clara u oscura como la maqueta.</p>
        <button className="btn primary ct-wide" data-testid="export-profile" onClick={() => void exportProfile()}><Icon name="download" size={16} />Exportar cuadrícula (PNG)</button>
        <p className="hint small">Es una maqueta para planear: no publica ni se conecta a ninguna red.</p>
      </Section>
    </aside>
  );
}
