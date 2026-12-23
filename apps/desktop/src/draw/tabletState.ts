/**
 * Última lectura de la tableta gráfica que llega desde la parte nativa (solo macOS, donde la vista web la presenta
 * como un ratón). Vacío en los demás equipos.
 */
export interface TabletSample { active: boolean; p: number; tx: number; ty: number; eraser: boolean }

export const tablet: TabletSample = { active: false, p: 0, tx: 0, ty: 0, eraser: false };

export async function listenTablet(): Promise<void> {
  const { listen } = await import("@tauri-apps/api/event");
  await listen<TabletSample>("tablet-sample", (e) => void Object.assign(tablet, e.payload));
}
