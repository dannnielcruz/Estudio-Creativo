import { defineCommands } from "../registry";
import type { Command } from "../types";
import { exportDeckPdf, newPresentation, openBrandManual, openDecks, startPresenting } from "../../content/deckActions";

const base = { space: "contenido" as const, group: "Espacio" as const };
const open = (then: () => void) => () => { openDecks(); then(); };

defineCommands(<Command[]>[
  { id: "presentacion.nueva", title: "Nueva presentación", hint: "Láminas con los colores y tipografías de tu marca", ...base, keywords: "slides diapositivas keynote powerpoint ppt pitch deck google slides propuesta cliente", run: newPresentation },
  { id: "presentacion.presentar", title: "Presentar a pantalla completa", hint: "Muestra las láminas una a una", ...base, needsDoc: true, keywords: "proyectar modo presentacion slideshow diapositivas pantalla completa exponer", run: open(() => startPresenting()) },
  { id: "presentacion.pdf", title: "Exportar presentación en PDF", ...base, group: "Archivo", needsDoc: true, keywords: "pdf slides diapositivas entregar cliente descargar manual", run: open(() => void exportDeckPdf()) },
  { id: "marca.manual", title: "Crear manual de marca", hint: "PDF con logotipos, usos, colores y tipografías", ...base, keywords: "brand book guidelines guia de marca identidad manual de identidad corporativa usos del logo entregable", run: () => openBrandManual() },
]);
