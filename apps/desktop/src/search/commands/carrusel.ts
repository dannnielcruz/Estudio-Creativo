import { defineCommands } from "../registry";
import { goSpace } from "./general";
import { useApp } from "../../store";
import { useContent } from "../../content/contentStore";
import { duplicateCurrentSlide, openPreview } from "../../content/carouselActions";
import type { Command } from "../types";

const base = { space: "contenido" as const, needsDoc: true, group: "Espacio" as const };
const social = () => { goSpace("contenido"); useContent.getState().set({ view: "crear", tab: "redes" }); };
/** Lleva a redes y avisa dónde está el control si todavía no hay carrusel. */
const needCarousel = (where: string) => () => {
  social();
  if (!useApp.getState().doc?.content?.carousels.length) useApp.getState().toast("Primero crea un carrusel en el panel «Carrusel».");
  else useApp.getState().toast(where);
};

defineCommands(<Command[]>[
  { id: "carrusel.vista-previa", title: "Vista previa del carrusel", hint: "Deslízalo como se verá publicado", ...base, shortcut: "P", keywords: "preview swipe deslizar simular previsualizar publicacion carousel instagram tiktok linkedin", run: () => { social(); openPreview(); } },
  { id: "carrusel.duplicar-lamina", title: "Duplicar lámina del carrusel", hint: "Copia la lámina elegida a continuación", ...base, keywords: "duplicate slide diapositiva copiar pagina carousel", run: () => { social(); duplicateCurrentSlide(); } },
  { id: "carrusel.texto", title: "Texto de la publicación y hashtags", hint: "Caption y texto alternativo por lámina", ...base, keywords: "caption pie de foto descripcion copy hashtags etiquetas alt text texto alternativo accesibilidad", run: needCarousel("Panel derecho → «Publicación».") },
  { id: "carrusel.cruzar", title: "Elemento que cruza entre láminas", hint: "Banda, círculo o texto continuo", ...base, keywords: "seamless panorama panoramico continuo cortar entre diapositivas puente carousel", run: needCarousel("Panel derecho → «Cruza entre láminas».") },
  { id: "carrusel.maestra", title: "Maestra del carrusel", hint: "Logotipo o pie repetido en todas las láminas", ...base, keywords: "master slide plantilla comun repetir logo pie de pagina estilos compartidos", run: needCarousel("Panel derecho → «Maestra y estilos».") },
  { id: "carrusel.exportar", title: "Exportar carrusel por láminas", hint: "PNG o JPG numerados, zip y caption en .txt", ...base, group: "Archivo", keywords: "export carousel slides diapositivas zip jpg png orden numerado descargar publicar", run: needCarousel("Panel derecho → «Carrusel» → Exportar.") },
]);
