import { useEffect, useState } from "react";
import { brandOf, brandStatus, ignoreBrandUpdate, textOn, unlinkBrand, type SavedBrand } from "@estudio/document";
import { applySavedBrand, exportBrandFile, importBrandFile, refreshBrands, removeSavedBrand, saveAsBrand, updateSavedBrand, useBrands } from "../brandLibraryStore";
import { useApp } from "../store";
import { Icon } from "./Icon";
import "./creative.css";

/** Marcas guardadas en este equipo y aviso cuando la del proyecto cambió (ADR 0123). */
export function SavedBrands() {
  const doc = useApp((s) => s.doc)!; const commit = useApp((s) => s.commit);
  const brands = useBrands((s) => s.brands); const loaded = useBrands((s) => s.loaded);
  const [confirm, setConfirm] = useState<string | null>(null);
  useEffect(() => { void refreshBrands(); }, []);
  const source = brandOf(doc).source;
  const linked = brands.find((b) => b.id === source?.id);
  const status = loaded ? brandStatus(doc, linked) : null;
  return (
    <section className="kit-card" aria-labelledby="kit-saved" data-testid="saved-brands">
      <div className="kit-head"><h3 id="kit-saved">Marcas guardadas</h3>
        <div className="btn-row">
          <button className="btn sm" data-testid="brand-import" onClick={() => void importBrandFile()}><Icon name="download" size={14} /> Importar</button>
          {(!source || status?.link === "missing") && <button className="btn sm primary" data-testid="brand-save" onClick={() => void saveAsBrand()}><Icon name="plus" size={14} /> Guardar este kit como marca</button>}
          {source && status?.link === "linked" && <button className="btn sm" data-testid="brand-save-copy" onClick={() => void saveAsBrand()}>Guardar como otra marca</button>}
        </div>
      </div>
      {linked && status?.libraryChanged && (
        <div className="sbrand-notice" role="status" data-testid="brand-changed">
          <p><b>La marca «{linked.kit.name}» cambió.</b> Este proyecto sigue como estaba.{status.projectChanged ? " Aquí también hay cambios: si tomas la nueva, se reemplazan (puedes deshacerlo)." : ""}</p>
          <div className="btn-row">
            <button className="btn sm primary" data-testid="brand-accept" onClick={() => applySavedBrand(linked)}>Actualizar este proyecto</button>
            <button className="btn sm" data-testid="brand-keep" onClick={() => commit("Dejar la marca como está", (d) => ignoreBrandUpdate(d, linked.hash))}>Dejar como está</button>
          </div>
        </div>
      )}
      {linked && status?.projectChanged && !status.libraryChanged && (
        <div className="sbrand-notice" role="status" data-testid="brand-local">
          <p>El kit de este proyecto es distinto de la marca guardada «{linked.kit.name}».</p>
          <div className="btn-row">
            <button className="btn sm" data-testid="brand-update" onClick={() => void updateSavedBrand()}>Guardar estos cambios en la marca</button>
            <button className="btn sm" data-testid="brand-revert" onClick={() => applySavedBrand(linked)}>Volver a la marca guardada</button>
          </div>
        </div>
      )}
      {status?.link === "missing" && <p className="hint" data-testid="brand-missing">Este kit viene de una marca que no está en este equipo. Guárdala o importa su archivo.</p>}
      {loaded && brands.length === 0 && <p className="hint">Guarda un kit para usarlo en cualquier proyecto, o importa el archivo de una marca de otro equipo.</p>}
      <ul className="sbrand-list">
        {brands.map((b) => <BrandRow key={b.id} brand={b} active={b.id === source?.id} confirming={confirm === b.id}
          onRemove={() => { if (confirm !== b.id) { setConfirm(b.id); return; } setConfirm(null); void removeSavedBrand(b.id); if (b.id === source?.id) commit("Quitar el vínculo con la marca", unlinkBrand); }} />)}
      </ul>
    </section>
  );
}

function BrandRow({ brand, active, confirming, onRemove }: { brand: SavedBrand; active: boolean; confirming: boolean; onRemove(): void }) {
  const logo = brand.kit.logos[0] && brand.assets[brand.kit.logos[0].assetId];
  return (
    <li className={"sbrand-row" + (active ? " on" : "")} data-testid="brand-row">
      <span className="sbrand-logo" aria-hidden>
        {logo ? <img src={logo.src} alt="" /> : <b style={{ background: brand.kit.colors[0]?.value, color: textOn(brand.kit.colors[0]?.value ?? "#000000"), fontFamily: brand.kit.fonts.heading }}>{brand.kit.name.slice(0, 1).toUpperCase()}</b>}
      </span>
      <span className="sbrand-name"><strong>{brand.kit.name}</strong>
        <span className="sbrand-swatches">{brand.kit.colors.slice(0, 6).map((c) => <i key={c.id} style={{ background: c.value }} />)}</span>
      </span>
      <span className="btn-row">
        {active ? <span className="hint small" data-testid="brand-active">En uso aquí</span> : <button className="btn sm" data-testid="brand-apply" onClick={() => applySavedBrand(brand)}>Usar aquí</button>}
        <button className="btn sm" data-testid="brand-export" onClick={() => void exportBrandFile(brand)}>Exportar archivo</button>
        <button className="btn sm" data-testid="brand-remove" onClick={onRemove}><Icon name="trash" size={14} /> {confirming ? "Confirmar borrado" : "Quitar"}</button>
      </span>
    </li>
  );
}
