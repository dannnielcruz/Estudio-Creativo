import { useChrome } from "./chromeStore";

/** Los paneles van siempre fijos, también en la tablet; solo se ocultan si la persona lo pide (botón, menú o Ctrl/⌘+.). */
export const isRightPanelOpen = () => !useChrome.getState().panelCollapsed;
export const toggleRightPanel = () => useChrome.getState().togglePanel();
