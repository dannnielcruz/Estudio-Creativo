/** Combinaciones como texto: "mod+shift+z", "alt+[", "space". `mod` = ⌘ en Mac y Ctrl en Windows/Linux. */
export const isMac = () => typeof navigator !== "undefined" && /Mac/i.test(navigator.platform);

const NAMED: Record<string, string> = { space: " ", esc: "escape", del: "delete", left: "arrowleft", right: "arrowright", up: "arrowup", down: "arrowdown", plus: "+", minus: "-" };
const CODES: Record<string, string> = { "[": "BracketLeft", "]": "BracketRight", "/": "Slash", "\\": "Backslash", ".": "Period", ",": "Comma", ";": "Semicolon", "'": "Quote", "=": "Equal", "-": "Minus" };

interface Parsed { mod: boolean; shift: boolean; alt: boolean; key: string }
const parse = (combo: string): Parsed => {
  const parts = combo.toLowerCase().split("+"); const raw = combo.endsWith("++") ? "+" : parts[parts.length - 1];
  return { mod: parts.includes("mod"), shift: parts.includes("shift"), alt: parts.includes("alt"), key: NAMED[raw] ?? raw };
};

export function matches(e: KeyboardEvent, combo: string): boolean {
  const p = parse(combo);
  if ((e.metaKey || e.ctrlKey) !== p.mod || e.shiftKey !== p.shift || e.altKey !== p.alt) return false;
  // Algunos teclados en pantalla mandan la tecla sin `code`: entonces vale el carácter.
  if (e.code && /^[0-9]$/.test(p.key)) return e.code === "Digit" + p.key;
  if (e.code && CODES[p.key]) return e.code === CODES[p.key];
  return e.key.toLowerCase() === p.key;
}

const MAC_SYM: Record<string, string> = { mod: "⌘", shift: "⇧", alt: "⌥" };
const KEY_LABEL: Record<string, string> = { del: "Supr", esc: "Esc", space: "Espacio", left: "←", right: "→", up: "↑", down: "↓", home: "Inicio", end: "Fin", enter: "Intro", backspace: "⌫", tab: "Tab", drag: "Arrastrar", drop: "Soltar", wheel: "Rueda" };

/** Texto para mostrar: "⇧⌘Z" en Mac, "Ctrl+Mayús+Z" en Windows. */
export function formatKeys(combo: string): string {
  const parts = combo.endsWith("++") ? [...combo.slice(0, -2).split("+").filter(Boolean), "+"] : combo.split("+");
  const mac = isMac();
  const mods = (mac ? ["alt", "shift", "mod"] : ["mod", "shift", "alt"]).filter((m) => parts.includes(m));
  const key = parts[parts.length - 1]; const k = KEY_LABEL[key] ?? (key.length === 1 ? key.toUpperCase() : key);
  if (mac) return mods.map((m) => MAC_SYM[m]).join("") + (KEY_LABEL[key] && key.length > 1 && /^[a-z]/.test(KEY_LABEL[key]) ? " " : "") + k;
  return [...mods.map((m) => ({ mod: "Ctrl", shift: "Mayús", alt: "Alt" }[m])), k].join("+");
}

const TEXT_INPUTS = ["text", "search", "email", "url", "password", "tel", "number", "date", "time", "datetime-local", "month", "week"];
const RANGE_KEYS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"];

/**
 * ¿El control con el foco se queda con esta tecla? Los campos donde se escribe se quedan con todo (incluido su
 * propio Ctrl+Z). Un deslizador, una casilla o una lista solo con las teclas que usan para moverse: si no, tras
 * ajustar el tamaño del pincel dejaban de responder todos los atajos. Sin evento (p. ej. al pegar) cuenta como
 * «escribiendo» solo un campo de texto o una lista.
 */
export function typing(t: EventTarget | null, e?: KeyboardEvent): boolean {
  const el = t as HTMLElement | null;
  if (!el) return false;
  if (el.tagName === "TEXTAREA" || el.isContentEditable) return true;
  const mod = !!e && (e.ctrlKey || e.metaKey);
  if (el.tagName === "SELECT") return !mod;
  if (el.tagName !== "INPUT") return false;
  const type = (el as HTMLInputElement).type;
  if (TEXT_INPUTS.includes(type)) return true;
  if (!e || mod) return false;
  return type === "range" ? RANGE_KEYS.includes(e.key) : e.key === " " || e.key === "Enter" || (type === "radio" && RANGE_KEYS.includes(e.key));
}

/**
 * Los lienzos anulan el `pointerdown`, así que el navegador no quita el foco del campo usado antes y ese campo
 * seguía quedándose con el teclado. Al tocar el área de trabajo lo soltamos a mano.
 */
export function releaseFieldFocus(e: Event) {
  const target = e.target as Element | null;
  const active = document.activeElement as HTMLElement | null;
  if (!active || (active.tagName !== "INPUT" && active.tagName !== "SELECT")) return;
  if (!target?.closest?.(".ws") || target.closest("input,select,textarea,label,button,[contenteditable=true],.optionsbar,.sidepanel,[role=dialog]")) return;
  active.blur();
}

/**
 * Algunos teclados en Android mandan las combinaciones con Ctrl sin decir qué letra es (`key` = "Unidentified"):
 * la sacamos de la tecla física, antes de que la lea ningún atajo.
 */
export function repairKey(e: KeyboardEvent) {
  if (e.key && e.key !== "Unidentified") return;
  const m = /^(?:Key([A-Z])|Digit([0-9]))$/.exec(e.code);
  if (m) Object.defineProperty(e, "key", { configurable: true, value: m[1]?.toLowerCase() ?? m[2] });
}
