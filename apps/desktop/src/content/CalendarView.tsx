import { useEffect, useState } from "react";
import {
  PLATFORMS, POST_STATUSES, isOverdue, monthGrid, platformLabel, postText, postTitle, projectDrafts, scheduledPosts, setPostText, shiftMonth,
  schedulePost, updateProfilePost, visiblePosts, atDate, type PlatformId, type PostStatus, type ProfilePost, type StudioDocument,
} from "@estudio/document";
import { useApp } from "../store";
import { Section } from "../components/Panels";
import { Icon } from "../components/Icon";
import { useContent } from "./contentStore";
import { KIND_LABEL, Media } from "./ProfileView";
import { importPosts } from "./profileActions";
import { noticeTarget, type NoticeTarget } from "./notify";
import { canPublish, expiryWarning, usePublish } from "../publish/client";
import { DEFAULT_TIME, exportIcs, exportPackage, scheduleDraftOn, scheduleOn, today, unscheduleSelected } from "./calendarActions";
import { PanelPin } from "../touch/PanelPin";

export const STATUS_LABEL: Record<PostStatus, string> = { borrador: "Borrador", lista: "Lista", programada: "Programada", publicada: "Publicada" };
const REMINDERS = [["", "Sin recordatorio"], ["0", "A la hora"], ["10", "10 minutos antes"], ["60", "1 hora antes"], ["1440", "1 día antes"]] as const;
/** Cuándo suena y qué no hace: se muestra junto al selector. */
export const REMINDER_HELP: Record<NoticeTarget, string> = {
  web: "Suena un tono y sale un aviso dentro de Estudio, solo con la app y este proyecto abiertos. Con la app cerrada no suena: añádelo a tu calendario y te avisa el calendario del equipo.",
  desktop: "Con Estudio y este proyecto abiertos suena un tono y sale un aviso; si la ventana está en segundo plano, también una notificación del sistema. Con la app cerrada no suena en Mac ni Windows: añádelo a tu calendario.",
  android: "Queda programado como notificación de Android y suena aunque Estudio esté cerrado; puede atrasarse unos minutos por el ahorro de batería. Hace falta permitir las notificaciones. Si fuerzas la detención de la app, Android lo borra.",
};

const WEEK = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const monthName = (m: string) => { const [y, mm] = m.split("-").map(Number); const s = new Date(y, mm - 1, 1).toLocaleDateString("es", { month: "long", year: "numeric" }); return s.charAt(0).toUpperCase() + s.slice(1); };
export const longDate = (at: string) => atDate(at).toLocaleDateString("es", { weekday: "short", day: "numeric", month: "short" });

/** Hora actual, refrescada cada minuto (para «Hoy» y «Atrasada»). */
function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = window.setInterval(() => setNow(new Date()), 30000); return () => window.clearInterval(t); }, []);
  return now;
}

const Thumb = ({ doc, post, size }: { doc: StudioDocument; post: ProfilePost; size: number }) => (
  <span className="cal-thumb" aria-hidden style={{ width: size, height: size }}><Media doc={doc} post={post} width={size} height={size} label="" /></span>
);

function Month({ doc, month }: { doc: StudioDocument; month: string }) {
  const { postId, calDay, set } = useContent();
  const byDay = new Map<string, ProfilePost[]>();
  for (const p of scheduledPosts(doc)) { const d = p.at!.slice(0, 10); byDay.set(d, [...(byDay.get(d) ?? []), p]); }
  const now = today(); const chosen = calDay ?? now;
  const touch = document.querySelector('.app[data-input="touch"]') !== null;
  const chip = touch ? 32 : 22;
  return (
    <div className="cal-month" data-testid="cal-month">
      {WEEK.map((w) => <span key={w} className="cal-week" aria-hidden>{w}</span>)}
      {monthGrid(month).map((d) => {
        const list = byDay.get(d) ?? [];
        return (
          <div key={d} className={"cal-day" + (d.startsWith(month) ? "" : " out") + (d === chosen ? " on" : "") + (d === now ? " today" : "")} data-testid="cal-day" data-day={d} onClick={() => set({ calDay: d })}>
            <button className="cal-num" aria-pressed={d === chosen} aria-label={`${Number(d.slice(8))} de ${monthName(d.slice(0, 7))}${list.length ? `, ${list.length} publicaciones` : ""}`}>{Number(d.slice(8))}</button>
            {list.slice(0, 2).map((p) => (
              <button key={p.id} className={"cal-chip" + (p.id === postId ? " on" : "")} data-testid="cal-chip" aria-pressed={p.id === postId} title={postTitle(doc, p)}
                aria-label={`${p.at!.slice(11)} ${postTitle(doc, p)}, ${STATUS_LABEL[p.status ?? "borrador"]}`} onClick={(e) => { e.stopPropagation(); set({ postId: p.id, calDay: d }); }}>
                <Thumb doc={doc} post={p} size={chip} /><span>{p.at!.slice(11)}</span>
              </button>
            ))}
            {list.length > 2 && <button className="cal-more" onClick={(e) => { e.stopPropagation(); set({ calDay: d, calMode: "cola" }); }}>+{list.length - 2}</button>}
          </div>
        );
      })}
    </div>
  );
}

function Row({ doc, post, now }: { doc: StudioDocument; post: ProfilePost; now: Date }) {
  const { postId, set } = useContent();
  const caption = postText(doc, post).caption;
  return (
    <button className={"cal-row" + (post.id === postId ? " on" : "")} data-testid="queue-row" aria-pressed={post.id === postId} onClick={() => set({ postId: post.id })}>
      <Thumb doc={doc} post={post} size={52} />
      <span className="cal-row-main">
        <strong>{postTitle(doc, post)}</strong>
        <small>{post.at ? `${longDate(post.at)} · ${post.at.slice(11)} · ${platformLabel(post.network ?? "instagram")}` : KIND_LABEL[post.kind]}</small>
        {caption && <small className="cal-cap">{caption}</small>}
      </span>
      <span className={"cal-status " + (isOverdue(post, now) ? "late" : post.status ?? "borrador")}>{isOverdue(post, now) ? "Atrasada" : STATUS_LABEL[post.status ?? "borrador"]}</span>
    </button>
  );
}

function Queue({ doc, now }: { doc: StudioDocument; now: Date }) {
  const dated = scheduledPosts(doc);
  const undated = visiblePosts(doc).filter((p) => !p.at);
  return (
    <div className="cal-queue" data-testid="cal-queue">
      {!dated.length && !undated.length && <p className="hint">Todavía no hay publicaciones. Programa una desde «Por programar».</p>}
      {dated.map((p) => <Row key={p.id} doc={doc} post={p} now={now} />)}
      {!!undated.length && <h4 className="pf-sub">Sin fecha</h4>}
      {undated.map((p) => <Row key={p.id} doc={doc} post={p} now={now} />)}
    </div>
  );
}

export function CalendarStage() {
  const doc = useApp((s) => s.doc)!; const { calMonth, calMode, set } = useContent();
  const now = useNow();
  const month = calMonth ?? today().slice(0, 7);
  return (
    <div className="ct-stage" data-testid="calendar-stage">
      <div className="ct-stage-top">
        <div className="seg sm" role="group" aria-label="Cómo ver el calendario">
          {([["mes", "Mes"], ["cola", "Cola"]] as const).map(([id, label]) => <button key={id} className={calMode === id ? "on" : ""} aria-pressed={calMode === id} data-testid={`cal-${id}`} onClick={() => set({ calMode: id })}>{label}</button>)}
        </div>
        <span className="grow" />
        {calMode === "mes" && <>
          <button className="btn sm icon" aria-label="Mes anterior" data-testid="cal-prev" onClick={() => set({ calMonth: shiftMonth(month, -1) })}><Icon name="stepBack" size={14} /></button>
          <strong data-testid="cal-title" aria-live="polite">{monthName(month)}</strong>
          <button className="btn sm icon" aria-label="Mes siguiente" data-testid="cal-next" onClick={() => set({ calMonth: shiftMonth(month, 1) })}><Icon name="stepFwd" size={14} /></button>
          <button className="btn sm" onClick={() => set({ calMonth: null, calDay: today() })}>Hoy</button>
        </>}
      </div>
      <div className="cal-body">{calMode === "mes" ? <Month doc={doc} month={month} /> : <Queue doc={doc} now={now} />}</div>
    </div>
  );
}

export function CalendarLeft() {
  const doc = useApp((s) => s.doc)!; const { calDay } = useContent();
  const day = calDay ?? today();
  const now = useNow();
  const past = day < today() ? "Ese día ya pasó" : atDate(`${day}T${DEFAULT_TIME}`) < now ? "Esa hora ya pasó" : null;
  const label = longDate(`${day}T00:00`);
  const undated = visiblePosts(doc).filter((p) => !p.at);
  const drafts = projectDrafts(doc).filter((d) => !d.postId);
  return (
    <aside className="sidepanel ct-left" aria-label="Por programar"><PanelPin side="left" />
      <Section title="Por programar">
        <p className="hint small">Elige un día y toca una publicación: queda el {label} a las {DEFAULT_TIME}.</p>
        {past && <p className="cal-warn" role="status" data-testid="past-day">{past}: no habrá recordatorio a tiempo.</p>}
        <div className="ct-list">
          {undated.map((p) => <button key={p.id} className="ct-row cal-add" data-testid="unscheduled" onClick={() => scheduleOn(p.id, day)}><Thumb doc={doc} post={p} size={32} /><span className="ct-row-name">{postTitle(doc, p)}</span><small>{KIND_LABEL[p.kind]}</small><Icon name="plus" size={14} /></button>)}
          {drafts.map((d) => <button key={d.key} className="ct-row cal-add" data-testid="cal-draft" onClick={() => scheduleDraftOn(d, day)}><Thumb doc={doc} post={{ id: d.key, kind: d.kind, ...d.source }} size={32} /><span className="ct-row-name">{d.label}</span><small>{KIND_LABEL[d.kind]}</small><Icon name="plus" size={14} /></button>)}
        </div>
        {!undated.length && !drafts.length && <p className="hint small">Todo tiene fecha. Lo que diseñes en «Crear» o agregues al perfil aparece aquí.</p>}
        <button className="btn ct-wide" onClick={() => void importPosts("foto").then(() => useContent.getState().set({ view: "calendario" }))}><Icon name="upload" size={15} />Importar imágenes</button>
      </Section>
    </aside>
  );
}

export function CalendarRight() {
  const doc = useApp((s) => s.doc)!; const commit = useApp((s) => s.commit);
  const preview = useApp((s) => s.preview); const endPreview = useApp((s) => s.endPreview);
  const { postId, calDay } = useContent();
  const now = useNow();
  const networks = usePublish((s) => s.networks);
  const warnings = networks.flatMap((n) => expiryWarning(n) ?? []);
  useEffect(() => { void usePublish.getState().refresh(); }, []);
  const post = visiblePosts(doc).find((p) => p.id === postId);
  const text = post ? postText(doc, post) : null;
  const patch = (label: string, p: Partial<ProfilePost>) => commit(label, (d) => updateProfilePost(d, post!.id, p));
  const setAt = (date: string, time: string) => { if (date && time) commit("Cambiar fecha", (d) => schedulePost(d, post!.id, `${date}T${time}`)); };
  return (
    <aside className="sidepanel ct-right" aria-label="Publicación del calendario"><PanelPin side="right" />
      <Section title="Publicación">
        {!post || !text ? <p className="hint">Toca una publicación del calendario o programa una desde «Por programar».</p> : (
          <div className="ct-texts" data-testid="cal-detail">
            <div className="cal-head"><Thumb doc={doc} post={post} size={52} /><div><strong>{postTitle(doc, post)}</strong><small>{KIND_LABEL[post.kind]}{isOverdue(post, now) ? " · Atrasada" : ""}</small></div></div>
            <label className="ct-area"><span>Red</span>
              <select value={post.network ?? ""} data-testid="cal-network" onChange={(e) => patch("Red de la publicación", { network: (e.target.value || undefined) as PlatformId | undefined })}>
                {!post.network && <option value="">Elige una red</option>}
                {PLATFORMS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
              </select></label>
            <div className="cal-when">
              <label className="ct-area"><span>Fecha</span><input type="date" data-testid="cal-date" value={post.at?.slice(0, 10) ?? ""} onChange={(e) => setAt(e.target.value, post.at?.slice(11) ?? "10:00")} /></label>
              <label className="ct-area"><span>Hora</span><input type="time" data-testid="cal-time" value={post.at?.slice(11) ?? ""} onChange={(e) => setAt(post.at?.slice(0, 10) ?? calDay ?? today(), e.target.value)} /></label>
            </div>
            <label className="ct-area"><span>Estado</span>
              <select value={post.status ?? "borrador"} data-testid="cal-status" onChange={(e) => patch("Estado de la publicación", { status: e.target.value as PostStatus })}>
                {POST_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
              </select></label>
            {isOverdue(post, now) && <p className="cal-warn" role="status" data-testid="past-warning">La fecha ya pasó. Cambia la fecha o márcala como publicada.</p>}
            {post.status === "publicada" ? <p className="hint small" data-testid="no-reminder">Ya publicada: sin recordatorio.</p> : <>
            <label className="ct-area"><span>Recordatorio</span>
              <select value={post.remind === undefined ? "" : String(post.remind)} disabled={!post.at} data-testid="cal-remind" onChange={(e) => patch("Recordatorio", { remind: e.target.value === "" ? undefined : Number(e.target.value) })}>
                {REMINDERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                {post.remind !== undefined && !REMINDERS.some(([v]) => v === String(post.remind)) && <option value={post.remind}>{post.remind} minutos antes</option>}
              </select></label>
            <p className="hint small" data-testid="reminder-help">{REMINDER_HELP[noticeTarget()]}</p>
            </>}
            <label className="ct-area"><span>Texto de la publicación</span><textarea rows={4} maxLength={2200} value={text.caption} data-testid="cal-caption" onChange={(e) => preview((d) => setPostText(d, post.id, { caption: e.target.value }))} onBlur={() => endPreview("Texto de la publicación")} /></label>
            <label className="ct-area"><span>Hashtags</span><input type="text" maxLength={600} value={text.hashtags} data-testid="cal-hashtags" onChange={(e) => preview((d) => setPostText(d, post.id, { hashtags: e.target.value }))} onBlur={() => endPreview("Hashtags")} /></label>
            {canPublish() && post.status !== "publicada" && <button className="btn primary ct-wide" data-testid="cal-publish" onClick={() => usePublish.getState().openConfirm(post.id)}><Icon name="upload" size={16} />Publicar ahora…</button>}
            <button className={"btn ct-wide" + (canPublish() ? "" : " primary")} data-testid="cal-package" onClick={() => void exportPackage(post.id)}><Icon name="download" size={16} />Exportar paquete para publicar</button>
            <button className="btn ct-wide" data-testid="cal-ics" disabled={!post.at} onClick={() => void exportIcs(post.id)}><Icon name="calendar" size={15} />Añadir a mi calendario (.ics)</button>
            {post.at && <button className="btn ct-wide" data-testid="cal-unschedule" onClick={unscheduleSelected}>Quitar la fecha</button>}
          </div>
        )}
      </Section>
      <Section title="Todo el calendario">
        <button className="btn ct-wide" data-testid="cal-ics-all" onClick={() => void exportIcs()}><Icon name="calendar" size={15} />Exportar fechas (.ics)</button>
        {canPublish() ? <>
          {warnings.map((w) => <p key={w} className="cal-warn" role="status" data-testid="pub-expiry">{w}</p>)}
          <button className="btn ct-wide" data-testid="cal-accounts" onClick={() => usePublish.getState().openAccounts()}>Cuentas para publicar</button>
          <p className="hint small">Nada se publica solo: a la hora elegida te avisa y tú confirmas cada publicación.</p>
        </> : <p className="hint small" data-testid="pub-unavailable">Publicar directo solo está en la app instalada (Mac, Windows y tablet): en el navegador no hay dónde guardar con seguridad el permiso de tus cuentas. A la hora elegida te avisa y tú subes el paquete.</p>}
      </Section>
    </aside>
  );
}
