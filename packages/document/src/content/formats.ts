/** Formatos de redes sociales con sus zonas seguras. Las medidas son orientativas: las plataformas las cambian. */
export interface Inset { top: number; right: number; bottom: number; left: number }
export interface AvoidZone { label: string; x: number; y: number; width: number; height: number }
export type FormatKind = "post" | "story" | "cover" | "thumb" | "banner";
export interface SocialFormat {
  id: string; platform: PlatformId; name: string; width: number; height: number; kind: FormatKind;
  /** Márgenes seguros como fracción del ancho/alto (texto y logos dentro de ellos). */
  safe: Inset;
  /** Zonas que la interfaz de la plataforma tapa (fracciones del lienzo). */
  avoid: AvoidZone[];
  note?: string;
}
export type PlatformId = "instagram" | "tiktok" | "facebook" | "linkedin" | "x" | "youtube" | "pinterest";
export const PLATFORMS: { id: PlatformId; label: string }[] = [
  { id: "instagram", label: "Instagram" }, { id: "tiktok", label: "TikTok" }, { id: "facebook", label: "Facebook" },
  { id: "linkedin", label: "LinkedIn" }, { id: "x", label: "X" }, { id: "youtube", label: "YouTube" }, { id: "pinterest", label: "Pinterest" },
];
const inset = (top: number, right = top, bottom = top, left = right): Inset => ({ top, right, bottom, left });
const STORY_AVOID: AvoidZone[] = [
  { label: "Perfil y cierre", x: 0, y: 0, width: 1, height: 0.14 },
  { label: "Responder y acciones", x: 0, y: 0.8, width: 1, height: 0.2 },
];

export const SOCIAL_FORMATS: SocialFormat[] = [
  { id: "ig-post", platform: "instagram", name: "Publicación 4:5", width: 1080, height: 1350, kind: "post", safe: inset(0.05, 0.0625), avoid: [], note: "El perfil recorta a 3:4: deja el texto lejos de los bordes." },
  { id: "ig-square", platform: "instagram", name: "Publicación cuadrada", width: 1080, height: 1080, kind: "post", safe: inset(0.06, 0.125), avoid: [], note: "En la cuadrícula del perfil se recorta a 3:4." },
  { id: "ig-story", platform: "instagram", name: "Historia / Reel", width: 1080, height: 1920, kind: "story", safe: inset(0.14, 0.06, 0.2), avoid: STORY_AVOID },
  { id: "ig-carousel", platform: "instagram", name: "Carrusel 4:5", width: 1080, height: 1350, kind: "post", safe: inset(0.05, 0.0625), avoid: [] },
  { id: "tt-video", platform: "tiktok", name: "Video / portada 9:16", width: 1080, height: 1920, kind: "story", safe: inset(0.1, 0.12, 0.22, 0.06),
    avoid: [{ label: "Botones laterales", x: 0.84, y: 0.45, width: 0.16, height: 0.4 }, { label: "Descripción y música", x: 0, y: 0.78, width: 1, height: 0.22 }] },
  { id: "fb-post", platform: "facebook", name: "Publicación", width: 1200, height: 630, kind: "post", safe: inset(0.06, 0.06), avoid: [] },
  { id: "fb-story", platform: "facebook", name: "Historia", width: 1080, height: 1920, kind: "story", safe: inset(0.14, 0.06, 0.2), avoid: STORY_AVOID },
  { id: "fb-cover", platform: "facebook", name: "Portada de página", width: 1702, height: 630, kind: "cover", safe: inset(0.06, 0.18), avoid: [], note: "Doble de 851×315, la medida que pide Facebook. En el celular se recortan los lados." },
  { id: "li-post", platform: "linkedin", name: "Publicación", width: 1200, height: 627, kind: "post", safe: inset(0.07, 0.06), avoid: [] },
  { id: "li-banner", platform: "linkedin", name: "Banner de perfil", width: 1584, height: 396, kind: "banner", safe: inset(0.12, 0.05),
    avoid: [{ label: "Foto de perfil", x: 0.02, y: 0.3, width: 0.2, height: 0.7 }] },
  { id: "x-post", platform: "x", name: "Imagen de publicación", width: 1600, height: 900, kind: "post", safe: inset(0.06, 0.06), avoid: [] },
  { id: "x-header", platform: "x", name: "Encabezado de perfil", width: 1500, height: 500, kind: "banner", safe: inset(0.14, 0.05),
    avoid: [{ label: "Foto de perfil", x: 0.02, y: 0.4, width: 0.2, height: 0.6 }] },
  { id: "yt-thumb", platform: "youtube", name: "Miniatura", width: 1280, height: 720, kind: "thumb", safe: inset(0.05, 0.05), avoid: [{ label: "Duración", x: 0.82, y: 0.86, width: 0.18, height: 0.14 }] },
  { id: "yt-banner", platform: "youtube", name: "Banner de canal", width: 2560, height: 1440, kind: "banner", safe: inset(0.353, 0.198), avoid: [], note: "Todo lo importante dentro del área central (1546×423)." },
  { id: "pin", platform: "pinterest", name: "Pin 2:3", width: 1000, height: 1500, kind: "post", safe: inset(0.06, 0.06), avoid: [] },
];

export const formatById = (id: string) => SOCIAL_FORMATS.find((f) => f.id === id);
export const formatsOf = (p: PlatformId) => SOCIAL_FORMATS.filter((f) => f.platform === p);
export const platformLabel = (p: PlatformId) => PLATFORMS.find((x) => x.id === p)!.label;
/** Rectángulo seguro en píxeles de un formato. */
export function safeRect(f: Pick<SocialFormat, "width" | "height" | "safe">) {
  const x = f.width * f.safe.left, y = f.height * f.safe.top;
  return { x, y, width: f.width * (1 - f.safe.left - f.safe.right), height: f.height * (1 - f.safe.top - f.safe.bottom) };
}
