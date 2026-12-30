import { colorAlpha, defaultGradient, MAX_OVERLAYS, uid, withOverlays, type FxOverlay, type Layer } from "@estudio/document";
import { useApp } from "../store";
import { ColorControl } from "../color";
import { Icon } from "./Icon";
import { PaintEditor } from "./VectorPanels";

const LABEL = "Superposición";

/** Colores y degradados apilados sobre la capa. La lista se ve como las capas: la de arriba tapa a las demás. */
export function FxOverlays({ l }: { l: Layer }) {
  const patchLayer = useApp((s) => s.patchLayer);
  const list = l.fx?.overlays ?? [];
  const end = () => useApp.getState().endPreview(LABEL);
  const save = (next: FxOverlay[], live = false, label = LABEL) => patchLayer(l.id, { fx: withOverlays(l.fx, next) } as Partial<Layer>, label, live);
  const set = (id: string, patch: Partial<FxOverlay>, live = false) => save(list.map((o) => (o.id === id ? { ...o, ...patch } : o)), live);
  const add = (paint: FxOverlay["paint"]) => save([...list, { id: uid("ov"), enabled: true, opacity: 1, paint }], false, "Agregar superposición");
  const move = (i: number, d: 1 | -1) => {
    const next = [...list];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    save(next, false, "Ordenar superposiciones");
  };
  // La primera superposición deja ver lo de abajo; así apilar varias se nota desde el principio.
  const full = list.length >= MAX_OVERLAYS;
  return (
    <div className="fx-group overlays" data-testid="fx-overlays">
      <b>Colores y degradados</b>
      <div className="row">
        <button className="btn sm" data-testid="overlay-add-color" disabled={full} onClick={() => add("#6d5efc")}><Icon name="plus" size={13} /> Color</button>
        <button className="btn sm" data-testid="overlay-add-gradient" disabled={full} onClick={() => add(defaultGradient("#6d5efc"))}><Icon name="plus" size={13} /> Degradado</button>
      </div>
      {list.map((o, i) => i).reverse().map((i) => {
        const o = list[i], n = i + 1;
        const name = `${typeof o.paint === "string" ? "Color" : "Degradado"} ${n}`;
        const pct = Math.round(o.opacity * 100);
        return (
          <div className="overlay-item" key={o.id} data-testid="overlay-item" data-name={name}>
            <div className="row">
              <label className="opt grow"><input type="checkbox" checked={o.enabled} aria-label={`Activar ${name}`} onChange={(e) => set(o.id, { enabled: e.target.checked })} /> {name}</label>
              <button className="icon-btn sm" title="Subir" aria-label={`Subir ${name}`} disabled={i === list.length - 1} onClick={() => move(i, 1)}>↑</button>
              <button className="icon-btn sm" title="Bajar" aria-label={`Bajar ${name}`} disabled={i === 0} onClick={() => move(i, -1)}>↓</button>
              <button className="icon-btn sm" title="Quitar" aria-label={`Quitar ${name}`} onClick={() => save(list.filter((x) => x.id !== o.id), false, "Quitar superposición")}><Icon name="x" size={13} /></button>
            </div>
            <label className="opt">Opacidad<input type="range" min={0} max={100} value={pct} aria-label={`Opacidad de ${name}`} onChange={(e) => set(o.id, { opacity: +e.target.value / 100 }, true)} onPointerUp={end} onKeyUp={end} /><span className="val">{pct}%</span></label>
            {typeof o.paint === "string"
              ? <div className="opt">Color<ColorControl label={`Color de ${name}`} value={colorAlpha(o.paint).color} onChange={(c) => set(o.id, { paint: c }, true)} onCommit={end} /></div>
              : <PaintEditor bare label={name} paint={o.paint} onDone={end} onChange={(p, live) => { if (p && (typeof p === "string" || (p.type !== "pattern" && p.type !== "mesh"))) set(o.id, { paint: p }, live); }} />}
          </div>
        );
      })}
    </div>
  );
}
