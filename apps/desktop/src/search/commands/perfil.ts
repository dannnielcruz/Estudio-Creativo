import { defineCommands } from "../registry";
import { goSpace } from "./general";
import { exportProfile, importPosts, openProfile } from "../../content/profileActions";
import type { Command } from "../types";

const base = { space: "contenido" as const, needsDoc: true, group: "Espacio" as const };
const go = (then?: () => void) => () => { goSpace("contenido"); openProfile(); then?.(); };

defineCommands(<Command[]>[
  { id: "perfil.abrir", title: "Maqueta de perfil", hint: "Cuadrícula, feed y vista vertical en un marco de teléfono", ...base, keywords: "profile preview grid cuadricula feed planear instagram tiktok vista previa de la cuenta", run: go() },
  { id: "perfil.importar", title: "Importar publicaciones al perfil", hint: "Imágenes que ya publicaste o vas a publicar", ...base, keywords: "import subir fotos anteriores cuadricula grid posts", run: go(() => void importPosts("foto")) },
  { id: "perfil.reel", title: "Portada de reel y su recorte", hint: "Cómo se ve la portada vertical en la cuadrícula", ...base, keywords: "reel cover thumbnail portada miniatura recorte video vertical", run: go(() => void importPosts("reel")) },
  { id: "perfil.exportar", title: "Exportar cuadrícula del perfil", hint: "PNG con el encabezado y las publicaciones en orden", ...base, group: "Archivo", keywords: "export grid cuadricula png mockup maqueta cliente", run: go(() => void exportProfile()) },
]);
