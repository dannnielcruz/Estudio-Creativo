/** Acciones que viven en App.tsx (diálogos del sistema, exportación) y que el buscador necesita invocar. App las registra al montar. */
export interface AppActions { open(): void; save(): void; exportAs(t: "png" | "jpg" | "tiff" | "pdf"): void }
let impl: AppActions | null = null;
export const setAppActions = (a: AppActions | null) => { impl = a; };
export const appActions = (): AppActions => impl ?? { open() {}, save() {}, exportAs() {} };
