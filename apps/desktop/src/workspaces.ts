export type WorkspaceId = "foto" | "dibujo" | "vector" | "revelado" | "video" | "motion" | "ui" | "marca" | "contenido";

export interface WorkspaceInfo {
  id: WorkspaceId;
  label: string;
  tagline: string;
  accent: string;
  ready: boolean;
  /** Ícono (id de Icon) */
  icon: string;
  /** Qué quieres crear (hub) */
  createTitle: string;
  presetGroup: "social" | "web" | "app" | "print" | "video";
  presetId: string;
}

export const WORKSPACES: WorkspaceInfo[] = [
  { id: "foto", label: "Foto", tagline: "Edita y retoca imágenes con capas", accent: "#3b82f6", ready: true,
    icon: "image", createTitle: "Editar una foto o crear una imagen", presetGroup: "social", presetId: "ig-square" },
  { id: "dibujo", label: "Dibujo", tagline: "Pinta e ilustra con pinceles y capas", accent: "#1f9ec9", ready: true,
    icon: "brush", createTitle: "Dibujar o pintar a mano", presetGroup: "social", presetId: "ig-square" },
  { id: "vector", label: "Vector", tagline: "Logos, íconos e ilustraciones", accent: "#f59e0b", ready: true,
    icon: "pen", createTitle: "Dibujar un logo o ilustración", presetGroup: "app", presetId: "icon" },
  { id: "revelado", label: "Revelado", tagline: "Ajusta luz y color de tus fotos", accent: "#14b8a6", ready: true,
    icon: "sliders", createTitle: "Revelar y organizar fotos", presetGroup: "print", presetId: "a4" },
  { id: "video", label: "Video", tagline: "Corta, une y exporta videos", accent: "#a855f7", ready: true,
    icon: "film", createTitle: "Editar un video", presetGroup: "video", presetId: "hd" },
  { id: "motion", label: "Motion", tagline: "Anima textos, formas y gráficos", accent: "#ec4899", ready: true,
    icon: "play", createTitle: "Crear una animación", presetGroup: "video", presetId: "hd" },
  { id: "ui", label: "UI / Web", tagline: "Diseña apps y sitios web", accent: "#22c55e", ready: true,
    icon: "layout", createTitle: "Diseñar una app o sitio web", presetGroup: "web", presetId: "web-desktop" },
  { id: "contenido", label: "Contenido", tagline: "Publicaciones para redes e íconos de app", accent: "#e5484d", ready: true,
    icon: "post", createTitle: "Crear publicaciones para redes o íconos", presetGroup: "social", presetId: "ig-post" },
  { id: "marca", label: "Marca y paletas", tagline: "Colores, tipografías y marca", accent: "#f97316", ready: true,
    icon: "palette", createTitle: "Crear una paleta o identidad de marca", presetGroup: "web", presetId: "og" },
];

/** Foto y Dibujo trabajan sobre el mismo lienzo de capas de píxeles: comparten herramientas y operaciones. */
export const isRaster = (ws: WorkspaceId) => ws === "foto" || ws === "dibujo";
/** ¿Sirve el modo actual para algo que pide el modo `space`? Dibujo hace todo lo que se hace en el lienzo de Foto. */
export const inSpace = (current: WorkspaceId, space: WorkspaceId) => current === space || (space === "foto" && current === "dibujo");
export const workspaceById = (id: WorkspaceId) => WORKSPACES.find((w) => w.id === id)!;
