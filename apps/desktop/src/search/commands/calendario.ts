import { defineCommands } from "../registry";
import { goSpace } from "./general";
import { exportIcs, exportPackage, openCalendar } from "../../content/calendarActions";
import type { Command } from "../types";
import { usePublish } from "../../publish/client";

const base = { space: "contenido" as const, needsDoc: true, group: "Espacio" as const };
const go = (mode: "mes" | "cola", then?: () => void) => () => { goSpace("contenido"); openCalendar(mode); then?.(); };

defineCommands(<Command[]>[
  { id: "calendario.abrir", title: "Calendario de contenido", hint: "Programa tus publicaciones por día y hora", ...base, keywords: "calendar agenda planear programar fecha hora mes schedule", run: go("mes") },
  { id: "calendario.cola", title: "Cola de publicaciones", hint: "Lo programado en orden, con su estado", ...base, keywords: "queue lista pendientes proximas estado borrador publicada", run: go("cola") },
  { id: "calendario.recordatorio", title: "Recordatorio para publicar", hint: "Aviso a la hora programada y archivo .ics", ...base, keywords: "reminder aviso alarma notificacion ics calendario google apple outlook", run: go("cola") },
  { id: "calendario.paquete", title: "Exportar paquete para publicar", hint: "Imágenes, texto y ficha en un .zip", ...base, group: "Archivo", keywords: "package zip listo para subir descargar publicacion", run: go("mes", () => void exportPackage()) },
  { id: "calendario.cuentas", title: "Cuentas para publicar en redes", hint: "Conecta Facebook, YouTube, Instagram o LinkedIn", ...base, needsDoc: false, keywords: "conectar facebook youtube instagram linkedin publicar token api cuenta red social", run: () => usePublish.getState().openAccounts() },
  { id: "calendario.ics", title: "Exportar fechas del calendario (.ics)", ...base, group: "Archivo", keywords: "ics ical exportar calendario del sistema", run: go("mes", () => void exportIcs()) },
]);
