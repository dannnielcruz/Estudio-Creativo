import { useBrandTab } from "../brandLibraryStore";
import { useMemo, useState } from "react";
import { useApp } from "../store";
import { DocPreview } from "../components/DocPreview";
import { Icon } from "../components/Icon";
import { BrandKitView } from "./BrandKit";
import { ColorControl } from "../color";
import { PanelPin } from "../touch/PanelPin";

const hsl2hex = (h: number, s: number, l: number) => {
  h = ((h % 360) + 360) % 360; s /= 100; l /= 100;
  const k = (n: number) => (n + h / 30) % 12; const a = s * Math.min(l, 1 - l);
  const f = (n: number) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
  return "#" + [f(0), f(8), f(4)].map((x) => x.toString(16).padStart(2, "0")).join("");
};
const hex2hsl = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16); const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; const d = mx - mn;
  let h = 0, s = 0;
  if (d) { s = d / (1 - Math.abs(2 * l - 1)); h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; }
  return [(h + 360) % 360, s * 100, l * 100];
};
const contrast = (hex: string) => { const n = parseInt(hex.slice(1), 16); const y = ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000; return y > 150 ? "#111" : "#fff"; };

const HARMONIES: Record<string, { label: string; offsets: number[] }> = {
  analogous: { label: "Análogos", offsets: [-30, -15, 0, 15, 30] },
  complementary: { label: "Complementarios", offsets: [0, 30, 180, 210, 150] },
  triad: { label: "Tríada", offsets: [0, 120, 240, 60, 300] },
  split: { label: "Complementario dividido", offsets: [0, 150, 210, 30, 330] },
  mono: { label: "Monocromático", offsets: [0, 0, 0, 0, 0] },
};

export function BrandWorkspace() {
  const { fg, setColors, toast } = useApp();
  const [harmony, setHarmony] = useState("analogous");
  const view = useBrandTab((s) => s.view); const setView = useBrandTab((s) => s.open);
  const [h, s, l] = hex2hsl(fg);
  const colors = useMemo(() => {
    const o = HARMONIES[harmony].offsets;
    return o.map((off, i) => harmony === "mono" ? hsl2hex(h, s, 18 + i * 17) : hsl2hex(h + off, s, i === 2 || i === 0 ? l : Math.min(85, Math.max(25, l + (i - 2) * 6))));
  }, [harmony, h, s, l]);
  const copy = async (c: string) => { try { await navigator.clipboard.writeText(c); toast(`${c} copiado`); } catch { toast(c); } setColors({ fg: c }); };
  return (
    <div className="ws ws-brand">
      <div className="ws-body">
        <div className="brand-main">
          <div className="seg brand-tabs" role="tablist" aria-label="Marca">
            <button role="tab" aria-selected={view === "paleta"} className={view === "paleta" ? "on" : ""} data-testid="brand-tab-paleta" onClick={() => setView("paleta")}>Paleta</button>
            <button role="tab" aria-selected={view === "kit"} className={view === "kit" ? "on" : ""} data-testid="brand-tab-kit" onClick={() => setView("kit")}>Kit de marca</button>
          </div>
          {view === "kit" ? <BrandKitView generated={colors} /> : <>
          <header>
            <h2>Paleta de colores</h2>
            <p className="hint">Elige un color base y descubre combinaciones armónicas. Haz clic en un color para copiarlo y usarlo como color principal en Foto.</p>
          </header>
          <div className="brand-controls">
            <div className="opt">Color base <ColorControl label="Color base" value={fg} onChange={(c) => setColors({ fg: c })} /> <b className="hex">{fg.toUpperCase()}</b></div>
            <div className="seg">{Object.entries(HARMONIES).map(([k, v]) => <button key={k} className={k === harmony ? "on" : ""} onClick={() => setHarmony(k)}>{v.label}</button>)}</div>
          </div>
          <div className="palette-card">
            <div className="swatches">
              {colors.map((c, i) => (
                <button key={i} className="chipcolor" style={{ background: c, color: contrast(c) }} onClick={() => copy(c)} title="Copiar color">
                  <Icon name="copy" size={16} /><span>{c.toUpperCase()}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="brand-board">
            <div className="bb-cover">
              <span className="bb-mark" style={{ background: colors[0] }} />
              <div className="bb-title">Tu marca</div>
              <div className="bb-sub">Así se ve tu paleta en un diseño</div>
              <div className="bb-actions"><span style={{ background: colors[2], color: contrast(colors[2]) }}>Botón principal</span><span style={{ background: colors[4], color: contrast(colors[4]) }}>Secundario</span></div>
            </div>
            <div className="bb-strip">{colors.map((c, i) => <i key={i} style={{ background: c }} />)}</div>
          </div>
          </>}
        </div>
        <aside className="sidepanel"><PanelPin side="right" />
          <div className="brand-side">
            <h3>Tu proyecto</h3>
            <div className="mini"><DocPreview /></div>
            <span className="meta">Es el mismo archivo que editas en Foto.</span>
          </div>
        </aside>
      </div>
    </div>
  );
}
