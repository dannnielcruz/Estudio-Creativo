import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { dueReminders, platformLabel, postTitle, type ProfilePost } from "@estudio/document";
import { useApp } from "../store";
import { Icon } from "../components/Icon";
import { useContent } from "./contentStore";
import { exportPackage } from "./calendarActions";
import { notifyIfAway, syncNotices } from "./notify";

const KEY = "estudio.avisos";
const keyOf = (p: ProfilePost) => `${p.id}|${p.at}|${p.remind}`;
const seen = (): string[] => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; } };
const remember = (k: string) => { try { localStorage.setItem(KEY, JSON.stringify([...seen().filter((x) => x !== k), k].slice(-200))); } catch { /* sin almacenamiento: avisará otra vez */ } };

/** El audio necesita un gesto previo: se prepara con el primer toque o tecla. */
let audio: AudioContext | null = null;
const unlock = () => { try { audio ??= new AudioContext(); void audio.resume(); } catch { /* sin audio */ } };
function chime() {
  if (!audio || audio.state !== "running") return;
  const t = audio.currentTime;
  [880, 1175].forEach((f, i) => {
    const o = audio!.createOscillator(), g = audio!.createGain(), at = t + i * 0.18;
    o.frequency.value = f; g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.18, at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.4);
    o.connect(g).connect(audio!.destination); o.start(at); o.stop(at + 0.45);
  });
}

/** Avisos del calendario del proyecto abierto (dentro de la app) y, en Android, los que quedan programados en el sistema. */
export function Reminders() {
  const doc = useApp((s) => s.doc);
  const [tick, setTick] = useState(0);
  const [shown, setShown] = useState<string[]>([]);
  useEffect(() => {
    const t = window.setInterval(() => setTick((n) => n + 1), 5000);
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => { window.clearInterval(t); window.removeEventListener("pointerdown", unlock); window.removeEventListener("keydown", unlock); };
  }, []);
  // se agrupan las ediciones antes de tocar las alarmas del sistema
  useEffect(() => {
    if (!doc) return;
    const t = window.setTimeout(() => syncNotices(doc), 1500);
    return () => window.clearTimeout(t);
  }, [doc?.id, doc?.content?.profile, doc?.content?.carousels]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!doc) return;
    const done = seen();
    const due = dueReminders(doc, new Date()).filter((p) => !done.includes(keyOf(p)) && !shown.includes(keyOf(p)));
    if (!due.length) return;
    setShown((s) => [...s, ...due.map(keyOf)]);
    chime();
    for (const p of due) void notifyIfAway(postTitle(doc, p), `Publicar en ${platformLabel(p.network ?? "instagram")} a las ${p.at!.slice(11)}`);
  }, [doc, tick, shown]);

  if (!doc) return null;
  const done = seen();
  const open = dueReminders(doc, new Date()).filter((p) => shown.includes(keyOf(p)) && !done.includes(keyOf(p)));
  if (!open.length) return null;
  const dismiss = (p: ProfilePost) => { remember(keyOf(p)); setTick((n) => n + 1); };
  const see = (p: ProfilePost) => {
    dismiss(p);
    useContent.getState().set({ view: "calendario", postId: p.id, calDay: p.at!.slice(0, 10), calMonth: p.at!.slice(0, 7) });
    useApp.getState().switchWorkspace("contenido");
  };
  return createPortal(
    <div className="cal-alerts" aria-live="assertive">
      {open.slice(0, 3).map((p) => (
        <div key={p.id} className="cal-alert" role="alert" data-testid="reminder">
          <Icon name="bell" size={18} />
          <div><strong>{postTitle(doc, p)}</strong><small>Publicar en {platformLabel(p.network ?? "instagram")} a las {p.at!.slice(11)}</small></div>
          <div className="cal-alert-actions">
            <button className="btn sm" onClick={() => see(p)}>Ver</button>
            <button className="btn sm" onClick={() => { dismiss(p); void exportPackage(p.id); }}>Exportar paquete</button>
            <button className="btn sm icon" aria-label="Cerrar aviso" onClick={() => dismiss(p)}><Icon name="x" size={14} /></button>
          </div>
        </div>
      ))}
    </div>,
    document.querySelector(".app") ?? document.body,
  );
}
