import { APP_INTER } from "../interfont";
import { uid } from "../ids";
import type { Asset, StudioDocument } from "../types";

/** Kit de marca: lo que Marca define una vez y el resto de espacios reutiliza (ADR 0007). */
export type BrandRole = "primary" | "secondary" | "accent" | "light" | "dark";
export const BRAND_ROLES: { id: BrandRole; label: string }[] = [
  { id: "primary", label: "Principal" }, { id: "secondary", label: "Secundario" }, { id: "accent", label: "Acento" },
  { id: "light", label: "Claro" }, { id: "dark", label: "Oscuro" },
];

export interface BrandColor { id: string; name: string; value: string; role?: BrandRole }
export interface BrandFonts { heading: string; body: string }
export type LogoVariant = "principal" | "monocromo" | "icono";
export const LOGO_VARIANTS: LogoVariant[] = ["principal", "monocromo", "icono"];
/** El logotipo vive como `Asset` del documento (se guarda dentro del `.estudio`); aquí solo se referencia. */
export interface BrandLogo { id: string; name: string; assetId: string; variant: LogoVariant }

/** De qué marca guardada salió el kit: `hash` es la versión que el proyecto aceptó; `ignored`, una nueva que prefirió no tomar. */
export interface BrandSource { id: string; hash: string; ignored?: string }
export interface BrandKit { name: string; colors: BrandColor[]; fonts: BrandFonts; logos: BrandLogo[]; source?: BrandSource }

/** Pilas de fuentes seguras (no se incrustan archivos de fuente: ver límites en docs/contenido.md). */
export const FONT_CHOICES: { label: string; value: string }[] = [
  { label: "Moderna (Inter)", value: APP_INTER },
  { label: "Clásica con serifa (Georgia)", value: "Georgia, 'Times New Roman', serif" },
  { label: "Neutra (Helvetica/Arial)", value: "'Helvetica Neue', Arial, sans-serif" },
  { label: "Humanista (Trebuchet)", value: "'Trebuchet MS', 'Segoe UI', sans-serif" },
  { label: "Elegante (Palatino)", value: "'Palatino Linotype', Palatino, 'Book Antiqua', serif" },
  { label: "Impacto (Impact)", value: "Impact, 'Arial Black', sans-serif" },
  { label: "Legible (Verdana)", value: "Verdana, Geneva, sans-serif" },
  { label: "Máquina de escribir (Courier)", value: "'Courier New', Courier, monospace" },
];

export const DEFAULT_BRAND: BrandKit = {
  name: "Mi marca",
  colors: [
    { id: "bc-primary", name: "Principal", value: "#6d5efc", role: "primary" },
    { id: "bc-secondary", name: "Secundario", value: "#e0559f", role: "secondary" },
    { id: "bc-accent", name: "Acento", value: "#f5b942", role: "accent" },
    { id: "bc-light", name: "Claro", value: "#f6f3ee", role: "light" },
    { id: "bc-dark", name: "Oscuro", value: "#17151f", role: "dark" },
  ],
  fonts: { heading: FONT_CHOICES[0].value, body: FONT_CHOICES[0].value },
  logos: [],
};

const HEX = /^#[0-9a-fA-F]{6}$/;
export const isHex = (v: unknown): v is string => typeof v === "string" && HEX.test(v);

/** Kit del documento o, si aún no hay, el de fábrica (nunca undefined: las plantillas siempre tienen colores). */
export const brandOf = (doc: Pick<StudioDocument, "brand">): BrandKit => doc.brand ?? DEFAULT_BRAND;

export type BrandRoles = Record<BrandRole, string>;
/** Un color por rol: usa el marcado con ese rol; si falta, el de fábrica. Los colores sin rol van de relleno. */
export function brandRoles(kit: BrandKit): BrandRoles {
  const out = {} as BrandRoles; const spare = kit.colors.filter((c) => !c.role);
  BRAND_ROLES.forEach((r, i) => {
    out[r.id] = kit.colors.find((c) => c.role === r.id)?.value ?? spare[i]?.value ?? DEFAULT_BRAND.colors.find((c) => c.role === r.id)!.value;
  });
  return out;
}

const lin = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
export function luminance(hex: string): number {
  const n = parseInt(hex.slice(1, 7), 16);
  return 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
}
export const contrastRatio = (a: string, b: string) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
/** Texto legible (blanco o casi negro) sobre un fondo. */
export const textOn = (bg: string) => (contrastRatio(bg, "#ffffff") >= contrastRatio(bg, "#16141c") ? "#ffffff" : "#16141c");

const touch = (d: StudioDocument): StudioDocument => ({ ...d, updatedAt: Date.now() });
const withBrand = (doc: StudioDocument, fn: (k: BrandKit) => BrandKit): StudioDocument => touch({ ...doc, brand: fn(brandOf(doc)) });

export const setBrandName = (doc: StudioDocument, name: string) => withBrand(doc, (k) => ({ ...k, name: name.trim().slice(0, 80) || "Mi marca" }));
export const setBrandFonts = (doc: StudioDocument, fonts: Partial<BrandFonts>) => withBrand(doc, (k) => ({ ...k, fonts: { ...k.fonts, ...fonts } }));

export function addBrandColor(doc: StudioDocument, value: string, name = "Color"): StudioDocument {
  if (!isHex(value)) return doc;
  return withBrand(doc, (k) => (k.colors.length >= 24 ? k : { ...k, colors: [...k.colors, { id: uid("bc"), name, value: value.toLowerCase() }] }));
}
export function updateBrandColor(doc: StudioDocument, id: string, patch: Partial<Omit<BrandColor, "id">>): StudioDocument {
  if (patch.value !== undefined && !isHex(patch.value)) return doc;
  return withBrand(doc, (k) => {
    // un rol solo lo tiene un color: al asignarlo se lo quita al anterior
    const colors = k.colors.map((c) => (c.id === id ? { ...c, ...patch } : patch.role && c.role === patch.role ? { ...c, role: undefined } : c));
    return { ...k, colors };
  });
}
export const removeBrandColor = (doc: StudioDocument, id: string) => withBrand(doc, (k) => ({ ...k, colors: k.colors.filter((c) => c.id !== id) }));

/** Reemplaza los colores del kit por una paleta (p. ej. la armonía generada en Marca): los 5 primeros toman los roles. */
export function setBrandPalette(doc: StudioDocument, colors: string[], names?: string[]): StudioDocument {
  const list = colors.filter(isHex).slice(0, 24);
  if (!list.length) return doc;
  const roleOrder: BrandRole[] = ["primary", "secondary", "accent", "light", "dark"];
  return withBrand(doc, (k) => ({ ...k, colors: list.map((value, i) => ({ id: uid("bc"), name: names?.[i] ?? BRAND_ROLES.find((r) => r.id === roleOrder[i])?.label ?? `Color ${i + 1}`, value: value.toLowerCase(), ...(roleOrder[i] ? { role: roleOrder[i] } : {}) })) }));
}

/** Registra un logotipo: la imagen se guarda como asset del documento. */
export function addBrandLogo(doc: StudioDocument, asset: Asset, name: string, variant: LogoVariant = "principal"): StudioDocument {
  if (brandOf(doc).logos.length >= 12) return doc;
  const logo: BrandLogo = { id: uid("logo"), name: name.slice(0, 80) || "Logotipo", assetId: asset.id, variant };
  const withAsset = { ...doc, assets: { ...doc.assets, [asset.id]: asset } };
  return withBrand(withAsset, (k) => ({ ...k, logos: [...k.logos, logo] }));
}
export const updateBrandLogo = (doc: StudioDocument, id: string, patch: Partial<Pick<BrandLogo, "name" | "variant">>) =>
  withBrand(doc, (k) => ({ ...k, logos: k.logos.map((l) => (l.id === id ? { ...l, ...patch } : l)) }));
export const removeBrandLogo = (doc: StudioDocument, id: string) => withBrand(doc, (k) => ({ ...k, logos: k.logos.filter((l) => l.id !== id) }));

/** Valida lo que vino del archivo; nunca confía en él. */
export function normalizeBrand(raw: any, assets: Record<string, Asset>): BrandKit | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const str = (v: unknown, max: number, def: string) => (typeof v === "string" && v.length <= max ? v : def);
  const colors: BrandColor[] = (Array.isArray(raw.colors) ? raw.colors : []).slice(0, 24)
    .filter((c: any) => c && isHex(c.value))
    .map((c: any) => ({ id: str(c.id, 100, uid("bc")), name: str(c.name, 80, "Color"), value: String(c.value).toLowerCase(),
      ...(BRAND_ROLES.some((r) => r.id === c.role) ? { role: c.role as BrandRole } : {}) }));
  const seenRole = new Set<string>();
  for (const c of colors) { if (c.role) { if (seenRole.has(c.role)) delete c.role; else seenRole.add(c.role); } }
  const logos: BrandLogo[] = (Array.isArray(raw.logos) ? raw.logos : []).slice(0, 12)
    .filter((l: any) => l && typeof l.assetId === "string" && assets[l.assetId])
    .map((l: any) => ({ id: str(l.id, 100, uid("logo")), name: str(l.name, 80, "Logotipo"), assetId: l.assetId, variant: LOGO_VARIANTS.includes(l.variant) ? l.variant : "principal" }));
  const font = (v: unknown, def: string) => (typeof v === "string" && v.length > 0 && v.length <= 200 && !/[;{}<>]/.test(v) ? v : def);
  const id = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 100;
  const src = raw.source;
  const source: BrandSource | undefined = src && id(src.id) && id(src.hash) ? { id: src.id, hash: src.hash, ...(id(src.ignored) ? { ignored: src.ignored } : {}) } : undefined;
  return { name: str(raw.name, 80, "Mi marca"), colors: colors.length ? colors : DEFAULT_BRAND.colors, logos, ...(source ? { source } : {}),
    fonts: { heading: font(raw.fonts?.heading, DEFAULT_BRAND.fonts.heading), body: font(raw.fonts?.body, DEFAULT_BRAND.fonts.body) } };
}
