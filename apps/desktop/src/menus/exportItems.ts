import { runExport } from "../components/MotionPanels";
import { useVideo } from "../video/videoStore";
import { usePhotoDialog } from "../photoOps";
import { usePsdExport } from "../components/PsdDialog";
import type { WorkspaceId } from "../workspaces";

type Raster = "png" | "jpg" | "tiff" | "pdf";

/** Opciones de «Exportar»: las mismas en la barra de escritorio y en el menú de la tablet. */
export const exportItems = (workspace: WorkspaceId, doExport: (t: Raster) => void): { label: string; run(): void; testid?: string }[] => [
  ...(workspace === "video" ? [{ label: "Video (MP4)…", run: () => useVideo.getState().set({ exportOpen: true }), testid: "export-video" }] : []),
  ...(workspace === "motion" ? [{ label: "Animación (video, GIF, Lottie)", run: () => void runExport(), testid: "export-anim" }] : []),
  { label: "PNG (con transparencia)", run: () => doExport("png") },
  { label: "JPG (más ligero)", run: () => doExport("jpg") },
  { label: "Para web: WebP, calidad y escala…", run: () => usePhotoDialog.getState().open("exportWeb"), testid: "export-web" },
  ...(workspace === "video" || workspace === "ui" ? [] : [{ label: "PSD (Photoshop, con capas)…", run: () => usePsdExport.getState().show(true), testid: "export-psd" }]),
  { label: "TIFF CMYK (imprenta)", run: () => doExport("tiff"), testid: "export-tiff" },
  { label: "PDF CMYK / PDF/X-4 (imprenta)", run: () => doExport("pdf"), testid: "export-pdf" },
  { label: "PDF con sangrado y marcas de corte…", run: () => usePhotoDialog.getState().open("printPdf"), testid: "export-pdf-print" },
];
