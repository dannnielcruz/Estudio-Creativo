import { useState } from "react";
import { CONSENT_STATEMENT, PITCH_LIMIT, getVideo, lineClip, lineState, type LineState, type VoiceLine, type VoicePerson } from "@estudio/document";
import { useApp } from "../../store";
import { pickFiles } from "../../platform";
import { Icon } from "../../components/Icon";
import { transport } from "../videoStore";
import { voiceEngine } from "./engine";
import { addLine, addVoice, generate, importLineAudio, moveLine, removeLine, removeVoice, setDuck, setVoiceFlag, subtitlesFromScript, updateLine, useVoice, voiceData } from "./voiceStore";

const STATE: Record<LineState, string> = { vacia: "Sin audio", lista: "Audio generado", cambio: "Falta regenerar", grabada: "Audio importado" };
/** En la tablet (también en DeX) no corre el motor de voz: ahí solo se importa, se escucha y se edita. */
const onTablet = () => /Android/i.test(navigator.userAgent);
const pickAudio = async () => (await pickFiles("audio/*,.m4a,.wav,.mp3"))[0];

export function VoicePanel() {
  const doc = useApp((s) => s.doc)!; const v = getVideo(doc); const data = voiceData(doc);
  const tablet = onTablet();
  const engine = tablet ? null : voiceEngine();
  const { busy, progress, error, selected, set } = useVoice();
  const open = data.lines.some((l) => l.id === selected) ? selected : data.lines[0]?.id;
  const written = data.lines.some((l) => l.text.trim());
  const pending = engine ? data.lines.filter((l) => l.text.trim() && ["vacia", "cambio"].includes(lineState(v, l, engine.id))).length : 0;
  const audioTracks = v.tracks.filter((t) => t.kind === "audio");
  return (
    <div className="vid-presets voice">
      {!engine && <p className="vid-help" data-testid="voice-unavailable">{tablet
        ? "La voz se genera en la Mac o en Windows. Abre aquí el mismo proyecto para escucharla y editarla, o importa la grabación de cada frase."
        : "La voz generada todavía no está disponible. Mientras tanto puedes escribir el guion e importar la grabación de cada frase."}</p>}
      {data.lines.length > 0 && (
        <ol className="cue-list" data-testid="voice-lines">
          {data.lines.map((l, i) => {
            const state = lineState(v, l, voiceEngine()?.id ?? "");
            const label = busy === l.id ? "Generando…" : STATE[state];
            const start = lineClip(v, l.id)?.start;
            if (l.id === open) return <Line key={l.id} line={l} n={i + 1} last={i === data.lines.length - 1} voices={data.voices} state={state} label={label} canGenerate={!!engine && !busy} />;
            return (
              <li key={l.id} className="cue voice-row" data-testid="voice-line">
                <button onClick={() => { set({ selected: l.id }); if (start !== undefined) transport.goto(start); }}>
                  <span className="cue-n">{i + 1}</span>
                  <span className="voice-preview">{l.text.trim() || "Frase vacía"}</span>
                  <span className="voice-meta">{data.voices.find((p) => p.id === l.voice)?.name ?? "Sin voz"} · <span data-testid="voice-state">{label}</span></span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
      <div className="subs-row">
        <button className="btn sm" data-testid="voice-add-line" onClick={addLine}><Icon name="plus" size={14} /> Frase</button>
        {engine && (busy || pending > 0) && <button className="btn primary sm" data-testid="voice-generate-all" disabled={!!busy} onClick={() => void generate()}>{busy ? `Generando ${progress}…` : `Generar ${pending}`}</button>}
        {engine && !busy && !pending && written && <span className="voice-done" role="status" data-testid="voice-done"><Icon name="check" size={14} /> Todo el guion tiene audio</span>}
      </div>
      {!data.lines.length && <p className="vid-help">Una frase por fila. Escribe [pausa] o [pausa 1.5] dentro del texto para hacer un silencio.</p>}
      {error && <p className="vid-help voice-error" role="alert">{error}</p>}
      <label className="opt-line"><span>Música bajo la voz</span>
        <select value={v.duckDb ?? 0} data-testid="voice-duck" onChange={(e) => setDuck(+e.target.value)}>
          <option value={0}>Sin cambio</option><option value={6}>Baja un poco</option><option value={12}>Baja</option><option value={20}>Baja mucho</option>
        </select>
      </label>
      {audioTracks.length > 0 && (
        <fieldset className="subs-auto">
          <legend className="vid-help">Pistas con voz (las demás bajan)</legend>
          {audioTracks.map((t) => <label key={t.id} className="voice-check"><input type="checkbox" checked={!!t.voice} data-testid="voice-track" onChange={(e) => setVoiceFlag(t.id, e.target.checked)} /> {t.name}</label>)}
        </fieldset>
      )}
      <button className="btn sm" data-testid="voice-subtitles" onClick={subtitlesFromScript}><Icon name="captions" size={14} /> Subtítulos del guion</button>
      <Voices voices={data.voices} />
    </div>
  );
}

function Line({ line, n, last, voices, state, label, canGenerate }: { line: VoiceLine; n: number; last: boolean; voices: VoicePerson[]; state: LineState; label: string; canGenerate: boolean }) {
  const start = lineClip(getVideo(useApp.getState().doc!), line.id)?.start;
  const recorded = state === "grabada";
  return (
    <li className="cue" data-testid="voice-line" aria-current="true">
      <div className="cue-head">
        <button className="cue-n" title="Ir a esta frase" disabled={start === undefined} onClick={() => start !== undefined && transport.goto(start)}>{n}</button>
        <span className="voice-state" data-testid="voice-state">{label}</span>
        <button className="vbtn sm" title="Subir" disabled={n === 1} onClick={() => moveLine(line.id, -1)}><Icon name="up" size={14} /></button>
        <button className="vbtn sm" title="Bajar" disabled={last} onClick={() => moveLine(line.id, 1)}><Icon name="down" size={14} /></button>
        <button className="vbtn sm" title="Borrar la frase y su audio" onClick={() => removeLine(line.id)}><Icon name="trash" size={14} /></button>
      </div>
      {/* Se guarda al salir del campo: un paso de deshacer por edición, no por letra. */}
      <textarea key={line.text} rows={2} aria-label={`Frase ${n}`} placeholder="Escribe lo que se va a decir" defaultValue={line.text} data-testid="voice-text"
        onBlur={(e) => e.target.value !== line.text && updateLine(line.id, { text: e.target.value })} />
      <label className="opt-line"><span>Voz</span>
        <select value={line.voice} data-testid="voice-select" onChange={(e) => updateLine(line.id, { voice: e.target.value })}>
          <option value="">{voices.length ? "Elige una voz" : "Sin voces registradas"}</option>
          {voices.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      <label className="opt-line"><span>Velocidad</span><input type="range" min={0.8} max={1.3} step={0.05} defaultValue={line.speed} key={line.speed} disabled={recorded} data-testid="voice-speed" onPointerUp={(e) => updateLine(line.id, { speed: +e.currentTarget.value })} onKeyUp={(e) => updateLine(line.id, { speed: +e.currentTarget.value })} /><b>{line.speed.toFixed(2)}×</b></label>
      <label className="opt-line"><span>Tono</span><input type="range" min={-PITCH_LIMIT} max={PITCH_LIMIT} step={0.5} defaultValue={line.pitch} key={line.pitch} disabled={recorded} data-testid="voice-pitch" onPointerUp={(e) => updateLine(line.id, { pitch: +e.currentTarget.value })} onKeyUp={(e) => updateLine(line.id, { pitch: +e.currentTarget.value })} /><b>{line.pitch > 0 ? "+" : ""}{line.pitch}</b></label>
      {recorded && <p className="vid-help">La velocidad y el tono solo cambian en la voz generada.</p>}
      <label className="opt-line"><span>Pausa después</span><input type="number" min={0} max={10} step={0.1} key={line.pauseAfter} defaultValue={line.pauseAfter} data-testid="voice-pause" onBlur={(e) => { const p = Math.max(0, +e.target.value || 0); if (p !== line.pauseAfter) updateLine(line.id, { pauseAfter: p }); }} /><b>s</b></label>
      <div className="subs-row">
        {canGenerate && <button className="btn sm" data-testid="voice-generate" disabled={!line.text.trim()} onClick={() => void generate(line.id)}>{state === "vacia" ? "Generar" : "Regenerar"}</button>}
        <button className="btn sm" data-testid="voice-import" onClick={async () => { const f = await pickAudio(); if (f) await importLineAudio(line.id, f); }}>Importar audio</button>
      </div>
    </li>
  );
}

function Voices({ voices }: { voices: VoicePerson[] }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(""); const [person, setPerson] = useState("");
  const [file, setFile] = useState<File | null>(null); const [accepted, setAccepted] = useState(false);
  const save = async () => {
    if (file && (await addVoice({ name, person, file, accepted }))) { setOpen(false); setName(""); setPerson(""); setFile(null); setAccepted(false); }
  };
  return (
    <div className="subs-auto" data-testid="voice-voices">
      <b className="voice-title">Voces con permiso</b>
      {voices.map((p) => (
        <div key={p.id} className="cue-actions">
          <span>{p.name} · {p.person}, {new Date(p.date).toLocaleDateString("es-MX")}</span>
          <button className="vbtn sm" title="Quitar esta voz" onClick={() => removeVoice(p.id)}><Icon name="trash" size={14} /></button>
        </div>
      ))}
      {!open ? <button className="btn sm" data-testid="voice-new" onClick={() => setOpen(true)}>Registrar una voz</button> : (
        <>
          <p className="vid-help">Solo tu voz o la de alguien que te dio permiso. Nada de famosos ni de terceros.</p>
          <label className="opt-line"><span>Persona</span><input value={person} onChange={(e) => setPerson(e.target.value)} data-testid="voice-person" /></label>
          <label className="opt-line"><span>Nombre de la voz</span><input value={name} placeholder={person} onChange={(e) => setName(e.target.value)} /></label>
          <button className="btn sm" data-testid="voice-reference" onClick={async () => setFile((await pickAudio()) ?? file)}>{file ? file.name : "Elegir grabación (20 a 30 s)"}</button>
          <label className="voice-check"><input type="checkbox" checked={accepted} data-testid="voice-consent" onChange={(e) => setAccepted(e.target.checked)} /> {CONSENT_STATEMENT}</label>
          <div className="subs-row">
            <button className="btn primary sm" data-testid="voice-save" disabled={!file || !person.trim() || !accepted} onClick={save}>Guardar voz</button>
            <button className="btn sm" onClick={() => setOpen(false)}>Cancelar</button>
          </div>
        </>
      )}
    </div>
  );
}
