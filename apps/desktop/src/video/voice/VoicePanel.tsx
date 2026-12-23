import { useState } from "react";
import { CONSENT_STATEMENT, getVideo, lineClip, lineState, type LineState, type VoiceLine, type VoicePerson } from "@estudio/document";
import { useApp } from "../../store";
import { pickFiles } from "../../platform";
import { Icon } from "../../components/Icon";
import { transport } from "../videoStore";
import { voiceEngine } from "./engine";
import { addLine, addVoice, generate, importLineAudio, moveLine, removeLine, removeVoice, setDuck, setVoiceFlag, subtitlesFromScript, updateLine, useVoice, voiceData } from "./voiceStore";

const STATE: Record<LineState, string> = { vacia: "Sin audio", lista: "Lista", cambio: "Cambió", grabada: "Grabada" };
const pickAudio = async () => (await pickFiles("audio/*,.m4a,.wav,.mp3"))[0];

export function VoicePanel() {
  const doc = useApp((s) => s.doc)!; const v = getVideo(doc); const data = voiceData(doc);
  const engine = voiceEngine();
  const { busy, progress, error } = useVoice();
  const pending = engine ? data.lines.filter((l) => l.text.trim() && ["vacia", "cambio"].includes(lineState(v, l, engine.id))).length : 0;
  const audioTracks = v.tracks.filter((t) => t.kind === "audio");
  return (
    <div className="vid-presets voice">
      {!engine && <p className="vid-help" data-testid="voice-unavailable">La voz generada todavía no está disponible. Mientras tanto puedes escribir el guion e importar la grabación de cada frase.</p>}
      {data.lines.length > 0 && (
        <ol className="cue-list" data-testid="voice-lines">
          {data.lines.map((l, i) => <Line key={l.id} line={l} n={i + 1} last={i === data.lines.length - 1} voices={data.voices} state={lineState(v, l, engine?.id ?? "")} start={lineClip(v, l.id)?.start} canGenerate={!!engine && !busy} busy={busy === l.id} />)}
        </ol>
      )}
      <div className="subs-row">
        <button className="btn sm" data-testid="voice-add-line" onClick={addLine}><Icon name="plus" size={14} /> Frase</button>
        {engine && <button className="btn primary sm" data-testid="voice-generate-all" disabled={!pending || !!busy} onClick={() => void generate()}>{busy ? `Generando ${progress}…` : pending ? `Generar ${pending}` : "Todo al día"}</button>}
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

function Line({ line, n, last, voices, state, start, canGenerate, busy }: { line: VoiceLine; n: number; last: boolean; voices: VoicePerson[]; state: LineState; start?: number; canGenerate: boolean; busy: boolean }) {
  return (
    <li className="cue" data-testid="voice-line">
      <div className="cue-head">
        <button className="cue-n" title="Ir a esta frase" disabled={start === undefined} onClick={() => start !== undefined && transport.goto(start)}>{n}</button>
        <span className="voice-state" data-testid="voice-state">{busy ? "Generando…" : STATE[state]}</span>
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
      <label className="opt-line"><span>Velocidad</span><input type="range" min={0.8} max={1.3} step={0.05} defaultValue={line.speed} key={line.speed} data-testid="voice-speed" onPointerUp={(e) => updateLine(line.id, { speed: +e.currentTarget.value })} onKeyUp={(e) => updateLine(line.id, { speed: +e.currentTarget.value })} /><b>{line.speed.toFixed(2)}×</b></label>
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
