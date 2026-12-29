import { toAppInter } from "@estudio/document";
import { useApp } from "./store";

/** Pasa a la Inter de la app todo lo que en el proyecto pedía la del equipo. Se puede deshacer. */
export function projectToAppInter() {
  const app = useApp.getState();
  if (!app.doc) return;
  if (toAppInter(app.doc) === app.doc) return app.toast("Este proyecto ya usa la Inter de la app.", "info");
  app.commit("Usar la Inter de la app", (d) => ({ ...toAppInter(d), updatedAt: Date.now() }));
  app.toast("El proyecto usa ahora la Inter de la app. Puedes deshacerlo.");
}
