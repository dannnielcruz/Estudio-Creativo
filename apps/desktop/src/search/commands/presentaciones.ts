import { defineCommands } from "../registry";
import type { Command } from "../types";
import { goSpace } from "./general";
import { useBrandTab } from "../../brandLibraryStore";
import { openDeckTemplates } from "../../content/deckTemplateStore";
import { exportDeckPdf, newPresentation, openBrandManual, openDecks, startPresenting } from "../../content/deckActions";

const base = { space: "contenido" as const, group: "Espacio" as const };
const open = (then: () => void) => () => { openDecks(); then(); };

const openSavedBrands = () => { goSpace("marca"); useBrandTab.getState().open("kit"); };

defineCommands(<Command[]>[
  { id: "presentacion.nueva", title: "Nueva presentación", hint: "Láminas con los colores y tipografías de tu marca", ...base, keywords: "slides diapositivas keynote powerpoint ppt pitch deck google slides propuesta cliente", run: newPresentation },
  { id: "presentacion.presentar", title: "Presentar a pantalla completa", hint: "Muestra las láminas una a una", ...base, needsDoc: true, keywords: "proyectar modo presentacion slideshow diapositivas pantalla completa exponer", run: open(() => startPresenting()) },
  { id: "presentacion.pdf", title: "Exportar presentación en PDF", ...base, group: "Archivo", needsDoc: true, keywords: "pdf slides diapositivas entregar cliente descargar manual", run: open(() => void exportDeckPdf()) },
  { id: "presentacion.plantillas", title: "Presentación desde plantilla", hint: "Propuesta, negocio, portafolio, informe, lanzamiento o taller", ...base, keywords: "plantillas de presentacion slides diapositivas pitch portafolio propuesta informe lanzamiento clase taller canva templates", run: openDeckTemplates },
  { id: "marca.guardadas", title: "Marcas guardadas", hint: "Guardar, usar y pasar marcas entre proyectos y equipos", ...base, space: "marca" as const, keywords: "varias marcas biblioteca de marcas clientes brand kit guardar importar exportar identidad reutilizar", run: openSavedBrands },
  { id: "marca.manual", title: "Crear manual de marca", hint: "PDF con logotipos, usos, colores y tipografías", ...base, keywords: "brand book guidelines guia de marca identidad manual de identidad corporativa usos del logo entregable", run: () => openBrandManual() },
]);
