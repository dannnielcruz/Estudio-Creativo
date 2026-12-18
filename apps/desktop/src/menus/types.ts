/** Modelo único de menús: lo pintan la barra dentro de la app y el menú nativo de macOS/Windows. */
export interface MenuEntry { label: string; run(): void; disabled?: boolean; /** Combinación (ver shortcuts/keys.ts); solo se muestra. */ keys?: string; testid?: string }
export type MenuItemDef = MenuEntry | "sep";
export interface MenuDef { id: string; label: string; icon: string; items: MenuItemDef[] }
