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
  if (/^[0-9]$/.test(p.key)) return e.code === "Digit" + p.key;
  if (CODES[p.key]) return e.code === CODES[p.key];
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

export const typing = (t: EventTarget | null) => { const el = t as HTMLElement | null; return !!el && (["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) || el.isContentEditable); };
