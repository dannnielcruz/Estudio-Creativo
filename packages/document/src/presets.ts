import { formatById } from "./content/formats";
import { deviceById } from "./ui/devices";

export interface Preset { id: string; name: string; width: number; height: number; note?: string }
export interface PresetGroup { id: "social" | "photo" | "web" | "app" | "print" | "video"; label: string; presets: Preset[] }

// Las medidas de redes y de dispositivos salen de una sola lista cada una, para que ningún modo las contradiga.
const social = (id: string, formatId: string, name: string, note?: string): Preset => { const f = formatById(formatId)!; return { id, name, width: f.width, height: f.height, ...(note ? { note } : {}) }; };
const device = (id: string, deviceId: string, name: string): Preset => { const d = deviceById(deviceId)!; return { id, name, width: d.w, height: d.h }; };

export const PRESET_GROUPS: PresetGroup[] = [
  { id: "social", label: "Redes sociales", presets: [
    social("ig-post", "ig-post", "Post de Instagram", "4:5"),
    social("ig-square", "ig-square", "Post cuadrado", "1:1"),
    social("story", "ig-story", "Historia / Reel / TikTok", "9:16"),
    social("yt-thumb", "yt-thumb", "Miniatura de YouTube", "16:9"),
    social("fb-cover", "fb-cover", "Portada de Facebook"),
    social("linkedin", "li-post", "Publicación de LinkedIn"),
    social("x-post", "x-post", "Imagen para X"),
  ]},
  { id: "photo", label: "Foto", presets: [
    { id: "photo-4x6", name: "Foto 10×15 cm", width: 1181, height: 1772, note: "300 ppp" },
    { id: "photo-5x7", name: "Foto 13×18 cm", width: 1535, height: 2126, note: "300 ppp" },
    { id: "photo-8x10", name: "Foto 20×25 cm", width: 2362, height: 2953, note: "300 ppp" },
    { id: "photo-24mp", name: "Cámara 24 MP", width: 6000, height: 4000, note: "3:2" },
    { id: "photo-12mp", name: "Celular 12 MP", width: 4032, height: 3024, note: "4:3" },
  ]},
  { id: "web", label: "Web", presets: [
    device("web-desktop", "desktop", "Escritorio"),
    device("web-hd", "desktop-hd", "Full HD"),
    device("web-tablet", "ipad-pro-11", "Tablet"),
    social("og", "fb-post", "Imagen para compartir (OG)"),
    { id: "banner", name: "Banner", width: 1920, height: 600 },
  ]},
  { id: "app", label: "App", presets: [
    device("iphone", "iphone-18-pro", "iPhone"),
    device("android", "android-compact", "Android"),
    device("ipad", "ipad", "iPad"),
    { id: "icon", name: "Ícono de app", width: 1024, height: 1024 },
  ]},
  { id: "print", label: "Impresión", presets: [
    { id: "a4", name: "A4 (300 ppp)", width: 2480, height: 3508 },
    { id: "letter", name: "Carta (300 ppp)", width: 2550, height: 3300 },
    { id: "card", name: "Tarjeta de presentación", width: 1050, height: 600 },
    { id: "poster", name: "Póster 50×70 cm", width: 5906, height: 8268 },
    { id: "a3", name: "A3 (300 ppp)", width: 3508, height: 4961 },
    { id: "a5", name: "A5 (300 ppp)", width: 1748, height: 2480 },
    { id: "legal", name: "Oficio / Legal (300 ppp)", width: 2550, height: 4200 },
    { id: "tabloid", name: "Tabloide (300 ppp)", width: 3300, height: 5100 },
  ]},
  { id: "video", label: "Video", presets: [
    { id: "hd", name: "HD 1080p", width: 1920, height: 1080 },
    { id: "uhd", name: "4K UHD", width: 3840, height: 2160 },
    { id: "vertical", name: "Vertical 9:16", width: 1080, height: 1920 },
    { id: "hd720", name: "HD 720p", width: 1280, height: 720 },
    { id: "qhd", name: "2K QHD 1440p", width: 2560, height: 1440 },
    { id: "vsquare", name: "Cuadrado 1:1", width: 1080, height: 1080 },
    { id: "v45", name: "Retrato 4:5", width: 1080, height: 1350 },
  ]},
];
