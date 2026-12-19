import { useEffect } from "react";
import { useApp } from "../store";
import { BASE_FONTS, cssFamily, familyLabel, useFonts } from "../fonts";

/** Selector de tipografía: las de la marca, las básicas y todas las instaladas en el equipo. */
export function FontSelect({ value, onChange, label = "Tipografía", testId }: { value: string; onChange(css: string): void; label?: string; testId?: string }) {
  const { families, canQuery, load, queryAll } = useFonts();
  const brand = useApp((s) => s.doc?.brand ?? null);
  useEffect(() => { load(); }, [load]);
  const brandFonts = brand ? [...new Set([brand.fonts.heading, brand.fonts.body])] : [];
  const have = new Set([...BASE_FONTS, ...brandFonts, ...families.map(cssFamily)]);
  return (
    <span className="font-select">
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} data-testid={testId} style={{ fontFamily: value, maxWidth: 190 }}>
        {!have.has(value) && <option value={value}>{familyLabel(value)}</option>}
        {brandFonts.length > 0 && <optgroup label="Marca">{brandFonts.map((f) => <option key={"b" + f} value={f}>{familyLabel(f)}</option>)}</optgroup>}
        <optgroup label="Básicas">{BASE_FONTS.map((f) => <option key={f} value={f}>{familyLabel(f)}</option>)}</optgroup>
        {families.length > 0 && <optgroup label={`En este equipo (${families.length})`}>{families.map((f) => <option key={f} value={cssFamily(f)} style={{ fontFamily: cssFamily(f) }}>{f}</option>)}</optgroup>}
      </select>
      {canQuery && <button className="chip" type="button" title="Leer todas las tipografías instaladas en este equipo" onClick={() => void queryAll()}>Todas</button>}
    </span>
  );
}
