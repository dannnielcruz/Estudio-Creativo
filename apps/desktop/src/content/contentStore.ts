import { create } from "zustand";
import type { IconPlatform, PlatformId } from "@estudio/document";

/** Estado efímero del espacio Contenido (ADR 0001 §2): nada de esto se guarda en el proyecto. */
interface ContentUi {
  tab: "redes" | "iconos" | "documento" | "presentacion";
  /** Presentación y lámina elegidas; `presenting` = lámina desde la que se está presentando. */
  deckId: string | null; slideId: string | null; presenting: number | null;
  platform: PlatformId; formatId: string;
  selectedId: string | null; showSafe: boolean;
  sizePick: string[]; slides: number; carouselFormat: string;
  scope: "uno" | "todas" | "carrusel"; scale: 1 | 2; ext: "png" | "jpg";
  iconId: string | null; iconTemplate: string;
  showKeylines: boolean; showLive: boolean; showMask: boolean; previewDark: boolean;
  iconPlatforms: IconPlatform[]; withSprite: boolean;
  busy: string | null;
  /** Vista de Contenido y, en Perfil, qué se está viendo (nada de esto se guarda). */
  view: "crear" | "perfil" | "calendario";
  /** Calendario: mes visible "AAAA-MM" (null = el actual), día elegido y si se ve como mes o como cola. */
  calMonth: string | null; calDay: string | null; calMode: "mes" | "cola";
  postId: string | null;
  mock: "perfil" | "feed" | "vertical";
  /** Maqueta clara u oscura; null = como la app. */
  mockDark: boolean | null;
  /** Vista previa con deslizamiento abierta. */
  preview: boolean;
  /** Exportar el carrusel en un .zip (si no, archivo por archivo). */
  zip: boolean;
  set(p: Partial<Omit<ContentUi, "set">>): void;
}
export const useContent = create<ContentUi>((set) => ({
  tab: "redes", deckId: null, slideId: null, presenting: null, platform: "instagram", formatId: "ig-post", selectedId: null, showSafe: true,
  sizePick: [], slides: 5, carouselFormat: "ig-carousel", scope: "uno", scale: 1, ext: "png",
  iconId: null, iconTemplate: "app-ios", showKeylines: true, showLive: true, showMask: true, previewDark: false,
  iconPlatforms: ["ios", "macos", "windows", "android", "web"], withSprite: true, busy: null, preview: false, zip: true, view: "crear", calMonth: null, calDay: null, calMode: "mes", postId: null, mock: "perfil", mockDark: null,
  set: (p) => set(p),
}));
