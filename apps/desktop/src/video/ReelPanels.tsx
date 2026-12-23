import { useMemo, useState } from "react";
import {
  CAPTION_ANIMS, CAPTION_COLOR, ENTER_TYPES, LOOP_TYPES, MAX_ENTER, MIN_ENTER, captionWords, type CaptionAnim, type EnterType, type LoopType, type VClip,
} from "@estudio/document";
import { Section } from "../components/Panels";
import { Slider } from "../components/RevealPanels";
import { ColorControl } from "../color";
import { pickFiles } from "../platform";
import { addSticker, addStickerFile, captionWholeTrack, clearBeats, cutOnBeats, findBeats, setCaption, setEnter, setLoop, zoomClip } from "./reelActions";
import { STICKERS, stickerCanvas } from "./stickers";

export const MUSIC_NOTE = "La música de la biblioteca de Instagram, TikTok u otra plataforma se agrega dentro de su app al publicar; aquí usa audio tuyo o con licencia.";

export function CaptionSection({ clip }: { clip: VClip }) {
  const cap = clip.caption;
  const approx = captionWords(clip).some((w) => w.approx);
  return (
    <Section title="Palabra por palabra">
      <label className="opt-line"><span>Animación</span>
        <select aria-label="Animación por palabra" data-testid="caption-anim" value={cap?.anim ?? ""} onChange={(e) => setCaption(clip.id, (e.target.value || null) as CaptionAnim | null)}>
          <option value="">Sin animación</option>
          {CAPTION_ANIMS.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select></label>
      {cap && (
        <>
          <div className="opt-line"><span>Color que destaca</span>
            <ColorControl label="Color que destaca" value={cap.color ?? CAPTION_COLOR} onChange={(c) => setCaption(clip.id, cap.anim, c)} onCommit={() => undefined} /></div>
          <button className="btn sm" data-testid="caption-all" onClick={() => captionWholeTrack(clip.id)}>Aplicar a toda la pista</button>
          <p className="vid-help" data-testid="caption-timing">{approx
            ? "Tiempos aproximados: se reparten según el largo de cada palabra. Los subtítulos automáticos traen el tiempo real de cada una."
            : "Usa el tiempo real de cada palabra de la transcripción."}</p>
        </>
      )}
    </Section>
  );
}

export function MotionSection({ clip }: { clip: VClip }) {
  const [dur, setDur] = useState<number | null>(null);
  const enter = clip.enter;
  return (
    <Section title="Entrada y movimiento" defaultOpen={!!(enter || clip.loop)}>
      <label className="opt-line"><span>Entrada</span>
        <select aria-label="Animación de entrada" data-testid="enter-type" value={enter?.type ?? ""} onChange={(e) => setEnter(clip.id, e.target.value ? { type: e.target.value as EnterType, duration: enter?.duration ?? 0.5 } : null)}>
          <option value="">Ninguna</option>
          {ENTER_TYPES.filter((t) => t.id !== "escribir" || (clip.kind === "title" && !clip.caption)).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select></label>
      {enter && <Slider label="Duración de la entrada (s)" value={dur ?? enter.duration} min={MIN_ENTER} max={MAX_ENTER} step={0.05} digits={2}
        onChange={setDur} onDone={() => { if (dur !== null) setEnter(clip.id, { ...enter, duration: dur }); setDur(null); }} />}
      <label className="opt-line"><span>En bucle</span>
        <select aria-label="Movimiento en bucle" data-testid="loop-type" value={clip.loop ?? ""} onChange={(e) => setLoop(clip.id, (e.target.value || null) as LoopType | null)}>
          <option value="">Ninguno</option>
          {LOOP_TYPES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select></label>
    </Section>
  );
}

export function ZoomSection({ clip }: { clip: VClip }) {
  const has = !!clip.keys?.scale?.length;
  return (
    <Section title="Zoom y punch-in" defaultOpen={has}>
      <div className="vid-presetrow">
        <button className="chipbtn" data-testid="zoom-in" onClick={() => zoomClip("acercar", clip.id)}>Acercar despacio</button>
        <button className="chipbtn" data-testid="zoom-out" onClick={() => zoomClip("alejar", clip.id)}>Alejar despacio</button>
        <button className="chipbtn" data-testid="zoom-punch" onClick={() => zoomClip("golpe", clip.id)} title="Acercamiento rápido en el cabezal (P)">Punch en el cabezal</button>
        {has && <button className="chipbtn" onClick={() => zoomClip("quitar", clip.id)}>Quitar</button>}
      </div>
      <p className="vid-help">Crea fotogramas clave de escala; los puedes ajustar en «Transformar».</p>
    </Section>
  );
}

export function BeatSection({ clip, open }: { clip: VClip; open?: boolean }) {
  const [every, setEvery] = useState(1); const [busy, setBusy] = useState(false);
  const blocked = !!clip.reverse || !!clip.curve?.length;
  return (
    <Section title="Ritmo" defaultOpen={open || !!clip.beats}>
      <button className="btn sm" data-testid="beats-find" disabled={busy} onClick={async () => { setBusy(true); try { await findBeats(clip.id); } finally { setBusy(false); } }}>
        {busy ? "Escuchando…" : clip.beats ? "Detectar de nuevo" : "Detectar golpes"}
      </button>
      {clip.beats && (
        <>
          <label className="opt-line"><span>Cortar cada</span>
            <select aria-label="Cortar cada" data-testid="beats-every" value={every} onChange={(e) => setEvery(+e.target.value)}>
              <option value={1}>golpe</option><option value={2}>2 golpes</option><option value={4}>4 golpes</option><option value={8}>8 golpes</option>
            </select></label>
          <div className="row">
            <button className="btn sm" data-testid="beats-cut" disabled={blocked} onClick={() => cutOnBeats(every)} title="Corta los clips de video seleccionados, o todos, en los golpes (B)">Cortar video en los golpes</button>
            <button className="btn sm" onClick={() => clearBeats(clip.id)}>Quitar golpes</button>
          </div>
          <p className="vid-help">{blocked ? "Con curva de velocidad o invertido no se pueden ubicar los golpes." : "Con el imán activado, los cortes y los clips se pegan a los golpes."}</p>
        </>
      )}
      <p className="vid-help" data-testid="music-note">{MUSIC_NOTE}</p>
    </Section>
  );
}

export function StickersPanel() {
  const thumbs = useMemo(() => STICKERS.map((s) => ({ ...s, src: stickerCanvas(s.id)?.toDataURL() ?? "" })), []);
  return (
    <div className="vid-presets">
      <p className="vid-help">Se colocan en el cabezal. Muévelos y cambia su tamaño en el panel derecho.</p>
      <div className="preset-grid">
        {thumbs.map((s) => (
          <button key={s.id} className="preset-card sticker-card" data-testid={"sticker-" + s.id} onClick={() => void addSticker(s.id)}>
            <img src={s.src} alt="" /><b>{s.name}</b>
          </button>
        ))}
      </div>
      <button className="btn wide" data-testid="sticker-import" onClick={async () => { const f = (await pickFiles("image/*,.gif"))[0]; if (f) await addStickerFile(f); }}>Importar sticker o GIF</button>
    </div>
  );
}
