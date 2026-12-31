// Verifica el contraste WCAG AA de los tokens de tokens.css (claro y oscuro) y escribe docs/diseno/contraste.md.
// Uso: node tools/design/contrast.mjs   (sale con código 1 si algún par requerido falla)
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const css = readFileSync("apps/desktop/src/tokens.css", "utf8");
const block = (sel) => css.match(new RegExp(sel.replace(/[[\]"]/g, "\\$&") + "\\s*\\{([\\s\\S]*?)\\n\\}"))?.[1] ?? "";
const vars = (s) => Object.fromEntries([...s.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
const root = vars(block(":root"));
const themes = {
  claro: { ...root, ...vars(block(':root[data-theme="light"]')) },
  oscuro: { ...root, ...vars(block(':root[data-theme="dark"]')) },
};
const hex = (h) => {
  h = h.replace("#", "");
  if (h.length === 3) h = [...h].map((c) => c + c).join("");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
};
const rgba = (v) => {
  const m = v.match(/rgba?\(([^)]+)\)/);
  if (!m) return [...hex(v), 1];
  const p = m[1].split(",").map(Number);
  return [p[0], p[1], p[2], p[3] ?? 1];
};
const over = (fg, bg) => {
  const [r, g, b, a] = rgba(fg);
  const B = rgba(bg);
  return [0, 1, 2].map((i) => Math.round([r, g, b][i] * a + B[i] * (1 - a)));
};
const lum = ([r, g, b]) => {
  const c = [r, g, b].map((v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a, b) => {
  const x = lum(a),
    y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
const accents = Object.fromEntries([...css.matchAll(/\[data-workspace="(\w+)"\]\s*\{([^}]*)\}/g)].map((m) => [m[1], vars(m[2])]));
const themeCss = readFileSync("apps/desktop/src/accent-themes.css", "utf8");
const accentThemes = {};
for (const m of themeCss.matchAll(/:root\[data-accent="(\w+)"\] \[data-workspace="(\w+)"\]\s*\{([^}]*)\}/g))
  (accentThemes[m[1]] ??= {})[m[2]] = vars(m[3]);
let fail = 0;
const out = [
  "# Contraste AA de los tokens",
  "",
  "Generado por `node tools/design/contrast.mjs` (falla en CI si un par requerido baja de su mínimo). Texto normal ≥ 4.5:1, texto grande/íconos/foco ≥ 3:1.",
  "",
];
for (const [name, t] of Object.entries(themes)) {
  const bg = hex(t.bg),
    surf = hex(t.surface),
    s2 = hex(t.surface2),
    glass = over(t.glass, t.bg);
  const rows = [];
  const add = (label, fg, bgc, bgName, min) => {
    const r = ratio(fg, bgc);
    const ok = r >= min;
    if (!ok) fail++;
    rows.push(`| ${label} | ${bgName} | ${r.toFixed(2)} | ${min} | ${ok ? "✅" : "❌"} |`);
  };
  for (const k of ["text", "text-2", "muted"]) {
    add(`--${k}`, hex(t[k]), bg, "--bg", 4.5);
    add(`--${k}`, hex(t[k]), surf, "--surface", 4.5);
    add(`--${k}`, hex(t[k]), glass, "--glass sobre --bg", 4.5);
    add(`--${k}`, hex(t[k]), s2, "--surface2", 4.5);
  }
  // Material teñido: acento del modo mezclado sobre el cristal (menús/barras: --tint-small; paneles grandes: --tint-large).
  const mix = (a, b, pct) => [0, 1, 2].map((i) => Math.round(a[i] * pct + b[i] * (1 - pct)));
  const pctOf = (v) => parseFloat(v) / 100;
  const strongBase = over(t["glass-strong"], t.bg);
  for (const [ws, v] of Object.entries(accents)) {
    const acc = root[`ws-${ws}`] ? hex(root[`ws-${ws}`]) : null;
    if (!acc) continue;
    for (const k of ["text", "text-2", "muted"]) {
      add(`--${k} sobre menú teñido · ${ws}`, hex(t[k]), mix(acc, strongBase, pctOf(t["tint-small"])), "--glass-strong-t", 4.5);
      add(`--${k} sobre panel teñido · ${ws}`, hex(t[k]), mix(acc, glass, pctOf(t["tint-large"])), "--glass-panel-t", 4.5);
    }
    const txt = name === "claro" ? v["accent-strong"] : (v["accent-dark"] ?? v.accent);
    if (txt && !txt.startsWith("var")) {
      const active = name === "claro" ? hex("#fffefc") : mix(acc, over("rgba(255,244,230,.06)", t.bg).concat([1]), 0.18);
      if (name === "claro") add(`modo activo del rail · ${ws} (texto de acento)`, hex(txt), active, "--rail-active", 4.5);
      else {
        // En oscuro el nombre del modo activo va en --text; el acento queda en el ícono y el borde (≥ 3:1).
        add(`modo activo del rail · ${ws} (nombre en --text)`, hex(t.text), active, "--rail-active", 4.5);
        add(`modo activo del rail · ${ws} (ícono de acento)`, hex(txt), active, "--rail-active", 3);
      }
    }
  }
  const brandMin = (c) => Math.min(ratio([255, 255, 255], hex(t.brand)), ratio([255, 255, 255], hex("#e0559f")));
  rows.push(
    `| texto blanco sobre degradado de marca (peor extremo) | violeta→rosa | ${brandMin().toFixed(2)} | 3 (texto en negrita ≥ 14px) | ${brandMin() >= 3 ? "✅" : "❌"} |`,
  );
  if (brandMin() < 3) fail++;
  add("--danger", hex(t.danger), surf, "--surface", 4.5);
  for (const [ws, v] of Object.entries(accents)) {
    const txt = name === "claro" ? v["accent-strong"] : (v["accent-dark"] ?? v["accent"]);
    if (!txt || txt.startsWith("var")) continue;
    add(`acento ${ws} (texto)`, hex(txt), surf, "--surface", 4.5);
  }
  // Relleno de las tarjetas de Inicio: texto blanco sobre --accent-strong (clásico y temas de acento)
  for (const [ws, v] of Object.entries(accents))
    if (v["accent-strong"] && !v["accent-strong"].startsWith("var"))
      add(`tarjeta ${ws} (blanco sobre relleno)`, [255, 255, 255], hex(v["accent-strong"]), "acento fuerte", 4.5);
  for (const [th, map] of Object.entries(accentThemes))
    for (const [ws, v] of Object.entries(map)) {
      const txt = name === "claro" ? v["accent-strong"] : v["accent-dark"];
      add(`tema ${th} · ${ws} (texto de acento)`, hex(txt), surf, "--surface", 4.5);
      if (name === "claro")
        add(`tema ${th} · ${ws} (blanco sobre relleno de tarjeta)`, [255, 255, 255], hex(v["accent-strong"]), "acento fuerte", 4.5);
    }
  out.push(`## Tema ${name}`, "", "| Par | Fondo | Ratio | Mínimo | AA |", "|---|---|---|---|---|", ...rows, "");
}
// Alto contraste (contrast.css): texto ≥ 7:1 (AAA) y bordes fuertes ≥ 3:1. Los acentos repiten la mezcla del CSS.
const hcCss = readFileSync("apps/desktop/src/contrast.css", "utf8");
const hcBlock = (sel) => vars(hcCss.match(new RegExp(sel.replace(/[[\]"]/g, "\\$&") + "\\s*\\{([\\s\\S]*?)\\n\\}"))?.[1] ?? "");
const toward = (c, to, pct) => [0, 1, 2].map((i) => Math.round(hex(c)[i] * pct + to * (1 - pct)));
const solid = (v) => ({ ...root, ...Object.fromEntries(Object.entries(v).filter(([k]) => k.startsWith("ws-"))) });
for (const [name, sel] of [
  ["claro", '[data-theme="light"]'],
  ["oscuro", '[data-theme="dark"]'],
]) {
  const t = { ...themes[name], ...hcBlock(`:root[data-contrast="high"]${sel}`) };
  const rows = [];
  const add = (label, fg, bgc, bgName, min) => {
    const r = ratio(fg, bgc);
    if (r < min) fail++;
    rows.push(`| ${label} | ${bgName} | ${r.toFixed(2)} | ${min} | ${r >= min ? "✅" : "❌"} |`);
  };
  for (const bgName of ["bg", "surface", "surface2"]) {
    for (const k of ["text", "text-2", "muted"]) add(`--${k}`, hex(t[k]), hex(t[bgName]), `--${bgName}`, 7);
    add("--border-strong", hex(t["border-strong"]), hex(t[bgName]), `--${bgName}`, 3);
  }
  add("--danger", hex(t.danger), hex(t.surface), "--surface", 7);
  const sets = { clasico: solid({}) };
  for (const m of themeCss.matchAll(/:root\[data-accent="(\w+)"\] \{([^}]*)\}/g)) sets[m[1]] = { ...root, ...vars(m[2]) };
  for (const [th, v] of Object.entries(sets))
    for (const ws of Object.keys(accents)) {
      if (!v[`ws-${ws}`]) continue;
      const fill = toward(v[`ws-strong-${ws}`], 0, 0.65);
      add(`${th} · ${ws} (blanco sobre relleno)`, [255, 255, 255], fill, "acento fuerte", 7);
      add(`${th} · ${ws} (texto de acento)`, name === "claro" ? fill : toward(v[`ws-${ws}`], 255, 0.45), hex(t.surface), "--surface", 7);
    }
  out.push(`## Alto contraste, tema ${name}`, "", "| Par | Fondo | Ratio | Mínimo | |", "|---|---|---|---|---|", ...rows, "");
}
mkdirSync("docs/diseno", { recursive: true });
writeFileSync("docs/diseno/contraste.md", out.join("\n"));
console.log(out.join("\n"));
process.exit(fail ? 1 : 0);
