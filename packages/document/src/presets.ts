export interface Preset { id: string; name: string; width: number; height: number; note?: string }
export interface PresetGroup { id: "social" | "photo" | "web" | "app" | "print" | "video"; label: string; presets: Preset[] }

export const PRESET_GROUPS: PresetGroup[] = [
  { id: "social", label: "Redes sociales", presets: [
    { id: "ig-post", name: "Post de Instagram", width: 1080, height: 1350, note: "4:5" },
    { id: "ig-square", name: "Post cuadrado", width: 1080, height: 1080, note: "1:1" },
    { id: "story", name: "Historia / Reel / TikTok", width: 1080, height: 1920, note: "9:16" },
    { id: "yt-thumb", name: "Miniatura de YouTube", width: 1280, height: 720, note: "16:9" },
    { id: "fb-cover", name: "Portada de Facebook", width: 1640, height: 624 },
    { id: "linkedin", name: "Publicación de LinkedIn", width: 1200, height: 627 },
    { id: "x-post", name: "Imagen para X", width: 1600, height: 900 },
  ]},
  { id: "photo", label: "Foto", presets: [
    { id: "photo-4x6", name: "Foto 10×15 cm", width: 1181, height: 1772, note: "300 ppp" },
    { id: "photo-5x7", name: "Foto 13×18 cm", width: 1535, height: 2126, note: "300 ppp" },
    { id: "photo-8x10", name: "Foto 20×25 cm", width: 2362, height: 2953, note: "300 ppp" },
    { id: "photo-24mp", name: "Cámara 24 MP", width: 6000, height: 4000, note: "3:2" },
    { id: "photo-12mp", name: "Celular 12 MP", width: 4032, height: 3024, note: "4:3" },
  ]},
  { id: "web", label: "Web", presets: [
    { id: "web-desktop", name: "Escritorio", width: 1440, height: 900 },
    { id: "web-hd", name: "Full HD", width: 1920, height: 1080 },
    { id: "web-tablet", name: "Tablet", width: 834, height: 1194 },
    { id: "og", name: "Imagen para compartir (OG)", width: 1200, height: 630 },
    { id: "banner", name: "Banner", width: 1920, height: 600 },
  ]},
  { id: "app", label: "App", presets: [
    { id: "iphone", name: "iPhone", width: 402, height: 874 },
    { id: "android", name: "Android", width: 360, height: 800 },
    { id: "ipad", name: "iPad", width: 820, height: 1180 },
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
