import { useEffect, useRef, useState } from "react";
import { MAX_ANGLES, clipEnd, getVideo, type MediaItem, type VClip } from "@estudio/document";
import { useApp } from "../store";
import { Icon } from "../components/Icon";
import { hasMedia } from "./mediaStore";
import { previewUrl } from "./proxyStore";
import { createMulticamFrom, multicamAt, switchCamera, useVideo } from "./videoStore";

/** Elegir las cámaras de una misma toma. */
export function MulticamDialog({ items, close }: { items: MediaItem[]; close: () => void }) {
  const videos = items.filter((m) => m.kind === "video" && hasMedia(m.id));
  const [chosen, setChosen] = useState<string[]>(videos.slice(0, MAX_ANGLES).map((m) => m.id));
  const [sync, setSync] = useState(true);
  const [busy, setBusy] = useState(false);
  const go = async () => { setBusy(true); await createMulticamFrom(chosen, sync); close(); };
  return (
    <div className="modal-scrim" role="presentation" onKeyDown={(e) => { if (e.key === "Escape" && !busy) close(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Crear multicámara" data-testid="multicam-dialog" style={{ width: 420 }}>
        <h2>Crear multicámara</h2>
        <p className="hint small">Elige las cámaras de la misma toma. La primera da el sonido.</p>
        {videos.map((m) => (
          <label className="opt-line" key={m.id}><span style={{ wordBreak: "break-all" }}>{m.name}</span>
            <input type="checkbox" checked={chosen.includes(m.id)} disabled={busy || (!chosen.includes(m.id) && chosen.length >= MAX_ANGLES)} onChange={(e) => setChosen(e.target.checked ? [...chosen, m.id] : chosen.filter((x) => x !== m.id))} />
          </label>
        ))}
        <label className="opt-line"><span>Sincronizar por el sonido</span><input type="checkbox" data-testid="multicam-sync" checked={sync} disabled={busy} onChange={(e) => setSync(e.target.checked)} /></label>
        <div className="btn-row" style={{ justifyContent: "flex-end" }}>
          <button className="btn" disabled={busy} onClick={close}>Cancelar</button>
          <button className="btn primary" data-testid="multicam-create" disabled={busy || chosen.length < 2} onClick={go}>{busy ? "Sincronizando…" : "Crear en el cabezal"}</button>
        </div>
      </div>
    </div>
  );
}

function Angle({ clip, index, item }: { clip: VClip; index: number; item: MediaItem }) {
  const ref = useRef<HTMLVideoElement>(null);
  const time = useVideo((s) => s.time), playing = useVideo((s) => s.playing);
  const mc = clip.multicam!;
  const at = Math.max(0, clip.in + (time - clip.start) - mc.angles[mc.active].offset + mc.angles[index].offset);
  useEffect(() => {
    const v = ref.current; if (!v) return;
    // En marcha solo se corrige si se desfasa; en pausa sigue al cabezal.
    if (Math.abs(v.currentTime - at) > (playing ? 0.3 : 0.05)) v.currentTime = at;
    if (playing && v.paused) void v.play().catch(() => undefined); else if (!playing && !v.paused) v.pause();
  }, [at, playing]);
  return (
    <button className={"mc-angle" + (mc.active === index ? " on" : "")} data-testid={"angle-" + (index + 1)} title={`Cambiar a ${item.name} en el cabezal (tecla ${index + 1})`} onClick={() => switchCamera(index)}>
      <video ref={ref} src={previewUrl(item.id) ?? undefined} muted playsInline preload="auto" />
      <span>{index + 1}</span>
    </button>
  );
}

/** Visor de cámaras del clip multicámara que está bajo el cabezal. */
export function MulticamBar() {
  const doc = useApp((s) => s.doc)!;
  useVideo((s) => { const c = multicamAt(s.time); return c ? c.id : ""; });
  const time = useVideo((s) => s.time);
  const clip = multicamAt(time);
  if (!clip || time >= clipEnd(clip)) return null;
  const media = getVideo(doc).media;
  return (
    <div className="mc-bar" data-testid="multicam-bar" aria-label="Cámaras">
      <Icon name="film" size={15} />
      {clip.multicam!.angles.map((a, i) => media[a.mediaId] && <Angle key={a.mediaId + i} clip={clip} index={i} item={media[a.mediaId]} />)}
    </div>
  );
}
