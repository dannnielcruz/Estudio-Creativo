import { useFlip } from "../chrome/flip";
import { NumberInput } from "./NumberInput";
import { useEffect, useRef, useState } from "react";
import { PRESET_GROUPS } from "@estudio/document";
import { useApp } from "../store";
import { androidApp } from "../platform";
import { WORKSPACES, type WorkspaceId } from "../workspaces";
import { type RecentItem } from "../storage";
import { dropRecent } from "../projects/actions";
import { useProjects } from "../projects/projectsStore";
import { Icon } from "./Icon";
import { useTouch } from "../touch/touchStore";
import { Collapse } from "../chrome/Collapse";
import { useSchool } from "../school/schoolStore";
import { fileActions, useFile } from "../fileStore";
import { useNewProject } from "./newProject/store";
import { cloudAvailable, cloudFolders, cloudScan, desktopFiles, type CloudFolder, type Entry } from "../fileio";

interface CloudProject extends Entry { provider: CloudFolder["label"] }

/** Proyectos más recientes de las carpetas de nube detectadas (solo escritorio). */
function useCloudRecents() {
  const [state, setState] = useState<{ folders: CloudFolder[]; items: CloudProject[] } | null>(null);
  useEffect(() => {
    if (!cloudAvailable() || androidApp()) return;
    let live = true;
    (async () => {
      const folders = await cloudFolders();
      const lists = await Promise.all(folders.map((f) => cloudScan(f.path).then((es) => es.map((e) => ({ ...e, provider: f.label }))).catch(() => [])));
      const items = lists.flat().sort((a, b) => (b.stat?.mtime ?? 0) - (a.stat?.mtime ?? 0)).slice(0, 8);
      if (live) setState({ folders, items });
    })().catch(() => live && setState({ folders: [], items: [] }));
    return () => { live = false; };
  }, []);
  return state;
}

/** Caja proporcional dentro de un área fija de 56 px de alto: formatos apaisados y verticales se leen igual de bien. */
const shapeStyle = (w: number, h: number): React.CSSProperties => {
  const r = Math.min(8, Math.max(0.125, (w || 1) / (h || 1)));
  return r >= 1 ? { width: Math.min(100, 56 * r), aspectRatio: String(r) } : { height: 56, aspectRatio: String(r) };
};

type Daypart = "manana" | "tarde" | "noche";
const daypartOf = (h = new Date().getHours()): Daypart => (h >= 6 && h < 13 ? "manana" : h >= 13 && h < 20 ? "tarde" : "noche");
const GREETING: Record<Daypart, string> = { manana: "Buenos días", tarde: "Buenas tardes", noche: "Buenas noches" };

/** Miniatura de un reciente: al pasar el cursor hace un recorrido rápido por los modos que usa el proyecto. */
function RecentThumb({ r, onOpen }: { r: RecentItem; onOpen(): void }) {
  const modes = (r.modes?.length ? r.modes : ["foto"]) as WorkspaceId[];
  const [i, setI] = useState(-1);
  const timer = useRef<number | null>(null);
  const stop = () => { if (timer.current) window.clearInterval(timer.current); timer.current = null; setI(-1); };
  const start = () => {
    if (modes.length < 2 || timer.current) return;
    setI(0);
    timer.current = window.setInterval(() => setI((v) => (v + 1) % modes.length), 650);
  };
  useEffect(() => stop, []);
  const w = i >= 0 ? WORKSPACES.find((x) => x.id === modes[i]) : null;
  return (
    <button className="thumb" data-testid="recent-thumb" data-touring={w ? w.id : undefined} style={w ? { ["--ws" as string]: `var(--ws-${w.id})` } : undefined}
      onClick={onOpen} onPointerEnter={start} onPointerLeave={stop} onFocus={start} onBlur={stop}>
      {r.thumb ? <img src={r.thumb} alt="" /> : <span />}
      {modes.length > 1 && (
        <span className="thumb-modes" aria-hidden>
          {modes.map((m, k) => <i key={m} className={k === i ? "on" : ""} style={{ ["--ws" as string]: `var(--ws-${m})` }} />)}
        </span>
      )}
      {w && <span className="thumb-tour" key={w.id}><Icon name={w.icon} size={16} /> {w.label}</span>}
    </button>
  );
}

/** Muestra visual sobria de cada espacio (formas genéricas, sin copiar interfaces de otros productos). */
function ModePreview({ id }: { id: WorkspaceId }) {
  const c = { fill: "none", stroke: "currentColor", strokeWidth: 2.5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  const body = {
    foto: (<><rect x="18" y="14" width="84" height="56" rx="10" {...c} opacity=".35" /><rect x="30" y="24" width="84" height="56" rx="10" {...c} opacity=".6" /><rect x="42" y="34" width="84" height="56" rx="10" {...c} /><path d="M50 82l22-22 16 16 10-10 20 20" {...c} /><circle cx="108" cy="50" r="6" {...c} /></>),
    vector: (<><path d="M22 80C40 20 80 20 98 60S130 90 140 40" {...c} /><rect x="17" y="75" width="10" height="10" rx="2" fill="currentColor" /><rect x="135" y="35" width="10" height="10" rx="2" fill="currentColor" /><circle cx="98" cy="60" r="5" {...c} /><path d="M98 60L120 38" {...c} opacity=".5" /><circle cx="120" cy="38" r="4" fill="currentColor" opacity=".6" /></>),
    revelado: (<><path d="M24 30h112M24 60h112M24 90h112" {...c} opacity=".35" /><circle cx="56" cy="30" r="8" {...c} /><circle cx="104" cy="60" r="8" {...c} /><circle cx="76" cy="90" r="8" {...c} /></>),
    video: (<><rect x="18" y="20" width="124" height="46" rx="10" {...c} opacity=".35" /><path d="M72 32l22 11-22 11z" {...c} /><rect x="18" y="78" width="52" height="14" rx="7" {...c} /><rect x="76" y="78" width="40" height="14" rx="7" {...c} opacity=".6" /><rect x="122" y="78" width="20" height="14" rx="7" {...c} opacity=".35" /></>),
  } as Partial<Record<WorkspaceId, React.ReactNode>>;
  if (!body[id]) return null;
  return <svg className="card-art" viewBox="0 0 160 100" aria-hidden="true" focusable="false">{body[id]}</svg>;
}

/** Tamaños del bento: XL = Crear proyecto (aparte), L = Foto/Vector, M = Revelado/Video, S = el resto. */
const SIZE: Record<WorkspaceId, "l" | "m" | "s"> = { foto: "l", dibujo: "s", vector: "l", revelado: "m", video: "m", motion: "s", ui: "s", contenido: "s", marca: "s" };
/** En el bento, Dibujo va al final, con las tarjetas chicas: así Foto, Vector, Revelado y Video conservan su sitio. */
const BENTO = [...WORKSPACES].sort((a, b) => Number(a.id === "dibujo") - Number(b.id === "dibujo"));
const QUICK: { label: string; w: number; h: number; ws: WorkspaceId }[] = [
  { label: "Post 1080²", w: 1080, h: 1080, ws: "foto" },
  { label: "Video HD", w: 1920, h: 1080, ws: "video" },
  { label: "A4", w: 2480, h: 3508, ws: "revelado" },
];

export function Home({ onOpen }: { onOpen(): void }) {
  const { newProject, recents, openRecent } = useApp();
  const [group, setGroup] = useState(PRESET_GROUPS[0].id);
  const [custom, setCustom] = useState({ w: 1920, h: 1080 });
  const [localRecents, setLocal] = useState(recents);
  const flip = useFlip<HTMLDivElement>([localRecents.map((r) => r.id).join(",")]);
  const cloud = useCloudRecents();
  const setDialog = useFile((s) => s.setDialog);
  const isTouch = useTouch((s) => s.isTouch);
  const openNewProject = useNewProject((s) => s.open);
  const scroller = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = scroller.current; const app = el?.closest<HTMLElement>(".app");
    if (!el || !app) return;
    const on = () => { app.dataset.homeScrolled = el.scrollTop > 8 ? "true" : "false"; };
    on(); el.addEventListener("scroll", on, { passive: true });
    return () => { el.removeEventListener("scroll", on); delete app.dataset.homeScrolled; };
  }, []);

  const create = (name: string, width: number, height: number, ws: WorkspaceId = "foto") =>
    newProject({ name, width, height, background: ws === "foto" || ws === "marca" ? "#ffffff" : "#ffffff" }, ws);
  const g = PRESET_GROUPS.find((x) => x.id === group)!;

  const hasRecents = localRecents.length > 0;
  const [daypart, setDaypart] = useState<Daypart>(daypartOf());
  useEffect(() => {
    document.documentElement.dataset.daypart = daypart;
    const t = window.setInterval(() => setDaypart(daypartOf()), 60_000);
    return () => { window.clearInterval(t); delete document.documentElement.dataset.daypart; };
  }, [daypart]);
  return (
    <main className="home" ref={scroller}>
      <section className="hero">
        <p className="greeting" data-testid="greeting"><Icon name={daypart === "noche" ? "moon" : "sun"} size={16} /> {GREETING[daypart]}</p>
        <h1>¿Qué quieres <span className="hero-grad">crear</span> hoy?</h1>
        <p>Un solo proyecto, nueve espacios. Cambia entre ellos con {isTouch ? "un toque" : "un clic"} sin cerrar nada.</p>
      </section>

      <section className="bento" aria-label="Espacios de trabajo" data-testid="bento">
        <div className="bento-create" data-testid="home-create">
          <span className="eyebrow"><Icon name="plus" size={14} /> Nuevo</span>
          <h2>Crear proyecto</h2>
          <p>Elige el espacio y los ajustes de tu proyecto. Todo se puede cambiar después.</p>
          <button className="btn primary big" onClick={() => openNewProject()} data-testid="home-create-open"><Icon name="plus" size={18} /> Crear proyecto</button>
          <div className="bento-chips" aria-label="Tamaños frecuentes">
            {QUICK.map((q) => <button key={q.label} className="chip" onClick={() => create(q.label, q.w, q.h, q.ws)} data-testid={`quick-${q.ws}`}>{q.label}</button>)}
          </div>
        </div>
        {BENTO.map((w) => (
            <button key={w.id} className="card" data-ws={w.id} data-size={SIZE[w.id]} style={{ ["--ws" as string]: `var(--ws-${w.id})`, ["--ws-s" as string]: `var(--ws-strong-${w.id})` }} title={w.tagline}
              onClick={() => openNewProject(w.id)}>
              {SIZE[w.id] !== "s" && <ModePreview id={w.id} />}
              <span className="card-icon"><Icon name={w.icon} size={SIZE[w.id] === "s" ? 20 : 26} /></span>
              <span className="card-body"><strong>{w.label}</strong><small>{SIZE[w.id] === "s" ? w.tagline : w.createTitle}</small></span>
            </button>
        ))}
      </section>

      <section className="panel-block recents-strip" data-testid="recents-strip">
        <div className="block-head">
          <h2>Recientes</h2>
          <div className="row">
            <button className="btn" onClick={() => useProjects.getState().show(true)} data-testid="home-projects" title="Todos tus proyectos, por cliente, carpeta y etiqueta">
              <Icon name="folders" size={16} /> Proyectos y clientes
            </button>
            <button className="btn" onClick={onOpen}><Icon name="open" size={16} /> Abrir archivo o imagen</button>
            <button className="btn" aria-disabled={!desktopFiles()} onClick={() => { if (desktopFiles()) setDialog("open"); }} data-testid="home-cloud"
              title={!desktopFiles() ? "Disponible en la app de escritorio" : androidApp() ? "Abre un proyecto de Google Drive" : "Abre un proyecto de iCloud Drive, OneDrive, Dropbox o Google Drive"}>
              <Icon name="cloud" size={16} /> Abrir desde la nube
            </button>
          </div>
        </div>
        {cloud && (
          <div className="cloud-recents" data-testid="cloud-recents">
            <h3>En tu nube</h3>
            {cloud.folders.length === 0 ? (
              <p className="empty">No encontramos carpetas de iCloud Drive, OneDrive, Dropbox ni Google Drive en este equipo. Si las usas, instala su app de escritorio e inicia sesión.</p>
            ) : cloud.items.length === 0 ? (
              <p className="empty">Carpetas conectadas: {cloud.folders.map((f) => f.label).join(", ")}. Aún no hay proyectos .estudio en ellas: usa Nube → Guardar en la nube.</p>
            ) : (
              <div className="cloud-cards">
                {cloud.items.map((p) => (
                  <button key={p.path} className="cloud-card" data-testid="cloud-recent" data-name={p.name} onClick={() => void fileActions.openPath(p.path)}>
                    <Icon name="cloud" size={18} />
                    <span className="nm" title={p.name}>{p.name.replace(/\.estudio$/i, "")}</span>
                    <small>{p.provider} · {p.stat ? new Date(p.stat.mtime / 1000).toLocaleDateString("es") : ""}</small>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {!hasRecents ? (
          <div className="empty-state">
            <span className="empty-art"><Icon name="image" size={22} /></span>
            <div><strong>Aquí aparecerán tus proyectos</strong><p>Todavía no hay ninguno. También puedes arrastrar una imagen a esta ventana.</p></div>
            <button className="btn primary" onClick={() => create("Proyecto de foto", 1080, 1080, "foto")}>Crear un proyecto</button>
          </div>
        ) : (
          <div className="recents" ref={flip}>
            {localRecents.map((r) => (
              <div key={r.id} data-flip={r.id} className="recent">
                <RecentThumb r={r} onOpen={() => openRecent(r.id, "foto")} />
                <div className="recent-meta">
                  <strong title={r.name}>{r.name}</strong>
                  <small>{r.width}×{r.height} · {new Date(r.updatedAt).toLocaleDateString("es")}</small>
                </div>
                <button className="icon-btn sm" title="Quitar" aria-label="Quitar de recientes" onClick={async () => { if (await dropRecent(r.id)) useApp.getState().toast("Quitado de Recientes. Sigue en Proyectos."); setLocal(localRecents.filter((x) => x.id !== r.id)); }}>
                  <Icon name="trash" size={15} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <Collapse title="Tamaños rápidos" hint="Medidas listas para cada plataforma">
        <div className="size-zone">
          <div className="block-head">
            <div className="seg">
              {PRESET_GROUPS.map((p) => (
                <button key={p.id} className={p.id === group ? "on" : ""} onClick={() => setGroup(p.id)}>{p.label}</button>
              ))}
            </div>
          </div>
          <div className="presets">
            {g.presets.map((p) => (
              <button key={p.id} className="preset" onClick={() => create(p.name, p.width, p.height)}>
                <span className="preset-stage"><span className="preset-shape" style={shapeStyle(p.width, p.height)} /></span>
                <strong>{p.name}</strong>
                <small>{p.width} × {p.height}{p.note ? ` · ${p.note}` : ""}</small>
              </button>
            ))}
            <div className="preset custom">
              <span className="preset-stage"><span className="preset-shape" style={shapeStyle(custom.w, custom.h)} /></span>
              <strong>Tamaño personalizado</strong>
              <div className="row">
                <NumberInput min={1} max={16384} aria-label="Ancho" value={custom.w} onValue={(w) => setCustom({ ...custom, w })} />
                <span>×</span>
                <NumberInput min={1} max={16384} aria-label="Alto" value={custom.h} onValue={(h) => setCustom({ ...custom, h })} />
              </div>
              <button className="btn primary" onClick={() => create("Sin título", custom.w, custom.h)}>Crear</button>
            </div>
          </div>
        </div>
      </Collapse>

      <section className="panel-block">
        <div className="block-head"><h2>Aprende en la Escuela</h2><p className="hint">Lecciones prácticas con un maestro dentro de la app.</p></div>
        <div className="row"><button className="btn primary" onClick={() => useSchool.getState().openCatalog()} data-testid="home-school"><Icon name="title" size={16} /> Abrir la Escuela</button></div>
      </section>
    </main>
  );
}
