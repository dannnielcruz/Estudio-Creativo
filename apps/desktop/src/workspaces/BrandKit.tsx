import {
  BRAND_ROLES, FONT_CHOICES, LOGO_VARIANTS, addBrandColor, addBrandLogo, addLayer, brandOf, brandRoles, newAsset, newRasterLayer, removeBrandColor, removeBrandLogo,
  setBrandFonts, setBrandName, setBrandPalette, textOn, updateBrandColor, updateBrandLogo, type BrandRole, type LogoVariant,
} from "@estudio/document";
import { useApp } from "../store";
import { Icon } from "../components/Icon";
import { loadImage } from "../render";
import { pickFiles, readFileAsDataURL } from "../platform";
import { ColorControl } from "../color";
import { openBrandManual } from "../content/deckActions";
import { SavedBrands } from "../components/SavedBrands";

const MAX_LOGO = 4 * 1024 * 1024;

/** Kit de marca: colores con rol, tipografías y logotipos. Vive en el documento y lo reutilizan Contenido, Foto, Vector y UI/Web. */
export function BrandKitView({ generated }: { generated: string[] }) {
  const doc = useApp((s) => s.doc)!; const commit = useApp((s) => s.commit); const preview = useApp((s) => s.preview); const endPreview = useApp((s) => s.endPreview); const toast = useApp((s) => s.toast);
  const kit = brandOf(doc); const roles = brandRoles(kit);
  const fontOptions = (cur: string) => (FONT_CHOICES.some((f) => f.value === cur) ? FONT_CHOICES : [{ label: cur.split(",")[0].replace(/['"]/g, ""), value: cur }, ...FONT_CHOICES]);
  const upload = async () => {
    const [file] = await pickFiles("image/png,image/jpeg,image/webp,image/svg+xml"); if (!file) return;
    if (file.size > MAX_LOGO) { toast("El logotipo pesa más de 4 MB.", "error"); return; }
    try {
      const src = await readFileAsDataURL(file); const img = await loadImage(src);
      const asset = newAsset(src, img.naturalWidth || 512, img.naturalHeight || 512, file.type || "image/png");
      commit("Agregar logotipo", (d) => addBrandLogo(d, asset, file.name.replace(/\.[^.]+$/, "")));
    } catch { toast("No se pudo leer el logotipo.", "error"); }
  };
  const place = (assetId: string, name: string) => {
    const a = doc.assets[assetId]; if (!a) return;
    const w = Math.round(Math.min(doc.width * 0.3, a.width)), h = Math.round((w * a.height) / a.width);
    const layer = { ...newRasterLayer(doc, name, assetId, { width: w, height: h }), x: Math.round((doc.width - w) / 2), y: Math.round((doc.height - h) / 2) };
    commit("Insertar logotipo", (d) => addLayer(d, layer, null)); toast(`«${name}» insertado en el proyecto`);
  };
  return (
    <div className="kit" data-testid="brand-kit">
      <header>
        <h2>Kit de marca</h2>
        <p className="hint">Defínelo una vez: Contenido lo usa en las plantillas y en los íconos, y Foto y Vector te lo ofrecen como colores y tipografías de un clic. Se guarda dentro del proyecto.</p>
        <button className="btn primary" data-testid="kit-manual" onClick={() => openBrandManual()}><Icon name="file" size={14} /> Manual de marca (PDF)</button>
      </header>
      <SavedBrands />
      <section className="kit-card">
        <label className="kit-name"><span>Nombre de la marca</span><input value={kit.name} aria-label="Nombre de la marca" data-testid="kit-name" onChange={(e) => commit("Nombre de la marca", (d) => setBrandName(d, e.target.value))} /></label>
      </section>
      <section className="kit-card" aria-labelledby="kit-colors">
        <div className="kit-head"><h3 id="kit-colors">Colores</h3>
          <div className="btn-row">
            <button className="btn sm" data-testid="kit-use-palette" onClick={() => { commit("Paleta de marca", (d) => setBrandPalette(d, generated)); toast("Paleta aplicada al kit"); }} title="Reemplaza los colores del kit por la armonía de la pestaña Paleta">Usar la paleta generada</button>
            <button className="btn sm" data-testid="kit-add-color" onClick={() => commit("Agregar color", (d) => addBrandColor(d, "#6d5efc", "Color nuevo"))}><Icon name="plus" size={14} /> Color</button>
          </div></div>
        <div className="kit-colors">
          {kit.colors.map((c) => (
            <div key={c.id} className="kit-color" data-testid="kit-color">
              <ColorControl label={`Color ${c.name}`} className="kit-chip" style={{ background: c.value, color: textOn(c.value) }} value={c.value} onChange={(v) => preview((d) => updateBrandColor(d, c.id, { value: v }))} onCommit={() => endPreview("Color de marca")}><span>{c.value.toUpperCase()}</span></ColorControl>
              <input value={c.name} aria-label="Nombre del color" onChange={(e) => commit("Nombre del color", (d) => updateBrandColor(d, c.id, { name: e.target.value.slice(0, 80) }))} />
              <div className="row">
                <select value={c.role ?? ""} aria-label={`Rol de ${c.name}`} onChange={(e) => commit("Rol del color", (d) => updateBrandColor(d, c.id, { role: (e.target.value || undefined) as BrandRole | undefined }))}>
                  <option value="">Sin rol</option>{BRAND_ROLES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                </select>
                <button className="icon-btn sm" aria-label={`Quitar ${c.name}`} disabled={kit.colors.length <= 1} onClick={() => commit("Quitar color", (d) => removeBrandColor(d, c.id))}><Icon name="trash" size={14} /></button>
              </div>
            </div>
          ))}
        </div>
        <p className="hint small">Los roles (principal, secundario, acento, claro y oscuro) le dicen a las plantillas qué color va en cada lugar.</p>
      </section>
      <section className="kit-card" aria-labelledby="kit-fonts">
        <h3 id="kit-fonts">Tipografías</h3>
        <div className="kit-fonts">
          {(["heading", "body"] as const).map((k) => (
            <div key={k} className="kit-font">
              <label><span>{k === "heading" ? "Títulos" : "Texto"}</span>
                <select value={kit.fonts[k]} data-testid={`kit-font-${k}`} aria-label={k === "heading" ? "Tipografía de títulos" : "Tipografía de texto"} onChange={(e) => commit("Tipografía de marca", (d) => setBrandFonts(d, { [k]: e.target.value }))}>
                  {fontOptions(kit.fonts[k]).map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
                </select></label>
              <p className="kit-sample" style={{ fontFamily: kit.fonts[k], fontWeight: k === "heading" ? 800 : 400, fontSize: k === "heading" ? 28 : 16 }}>{k === "heading" ? "Diseña con intención" : "Un párrafo corto muestra cómo se lee esta tipografía en tamaños pequeños."}</p>
            </div>
          ))}
        </div>
        <p className="hint small">Son tipografías que ya traen Mac y Windows, así se ven igual en cualquier equipo. No se incrustan archivos de fuente.</p>
      </section>
      <section className="kit-card" aria-labelledby="kit-logos">
        <div className="kit-head"><h3 id="kit-logos">Logotipos</h3><button className="btn sm" data-testid="kit-add-logo" onClick={upload}><Icon name="upload" size={14} /> Subir logotipo</button></div>
        {kit.logos.length === 0 ? <p className="hint">Sube tu logotipo (PNG, JPG, WebP o SVG, hasta 4 MB). Puedes tener la versión principal, monocromo e ícono.</p> : (
          <div className="kit-logos">
            {kit.logos.map((l) => (
              <div key={l.id} className="kit-logo" data-testid="kit-logo">
                <div className="kit-logo-art"><img src={doc.assets[l.assetId]?.src} alt={l.name} /></div>
                <input value={l.name} aria-label="Nombre del logotipo" onChange={(e) => commit("Nombre del logotipo", (d) => updateBrandLogo(d, l.id, { name: e.target.value.slice(0, 80) }))} />
                <div className="row">
                  <select value={l.variant} aria-label="Variante" onChange={(e) => commit("Variante del logotipo", (d) => updateBrandLogo(d, l.id, { variant: e.target.value as LogoVariant }))}>{LOGO_VARIANTS.map((v) => <option key={v} value={v}>{v[0].toUpperCase() + v.slice(1)}</option>)}</select>
                  <button className="btn sm" onClick={() => place(l.assetId, l.name)} title="Insertar en el lienzo del proyecto">Insertar</button>
                  <button className="icon-btn sm" aria-label={`Quitar ${l.name}`} onClick={() => commit("Quitar logotipo", (d) => removeBrandLogo(d, l.id))}><Icon name="trash" size={14} /></button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
      <section className="kit-board" style={{ background: roles.light, color: roles.dark }} aria-label="Vista previa del kit">
        <div className="kit-board-top" style={{ background: roles.primary, color: textOn(roles.primary) }}>
          {kit.logos[0] && <img src={doc.assets[kit.logos[0].assetId]?.src} alt="" />}
          <strong style={{ fontFamily: kit.fonts.heading }}>{kit.name}</strong>
        </div>
        <div className="kit-board-body">
          <h4 style={{ fontFamily: kit.fonts.heading }}>Así se ve tu marca</h4>
          <p style={{ fontFamily: kit.fonts.body }}>Colores, tipografías y logotipo trabajando juntos.</p>
          <span className="kit-btn" style={{ background: roles.accent, color: textOn(roles.accent), fontFamily: kit.fonts.body }}>Llamada a la acción</span>
        </div>
      </section>
    </div>
  );
}
