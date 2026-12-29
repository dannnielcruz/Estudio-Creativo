import { useApp } from "./store";
import { importSvgFile, importEpsFile } from "./vectorActions";
import { importImageInto } from "./uiActions";
import { importFiles as importVideoMedia } from "./video/videoStore";

const isSvg = (f: File) => /\.svg$/i.test(f.name) || f.type === "image/svg+xml";
const imageType = (f: File) => (f.type.startsWith("image/") ? f.type : /\.(png|jpe?g|webp|gif|svg)$/i.test(f.name) ? "image/*" : "");

/**
 * Entrega un archivo (soltado en la ventana o bajado de una cuenta de nube) al espacio activo:
 * capa de imagen, SVG, medio de video, imagen de un marco de UI o proyecto nuevo.
 */
export async function importIntoApp(f: File): Promise<void> {
  const st = useApp.getState();
  if (/\.psd$/i.test(f.name)) { await (await import("./psdImport")).openPsdFile(f); return; }
  const editing = !!st.doc && st.screen === "editor";
  if (editing && st.workspace === "video") { await importVideoMedia([f]); return; }
  if (st.workspace === "ui" && st.doc?.ui && editing && imageType(f) && !isSvg(f)) { await importImageInto(f, null); return; }
  if (/\.eps$/i.test(f.name)) { await importEpsFile(f); return; }
  if (isSvg(f) && (st.workspace === "vector" || !st.doc)) { await importSvgFile(f); return; }
  if (editing && imageType(f)) { await st.importImage(f); return; }
  await st.openFile(f);
}
