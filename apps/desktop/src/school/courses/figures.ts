/** Diagramas SVG de la teoría. Usan currentColor y el color del curso (--ws), así siguen el tema. */
const A = "var(--ws, #7c5cff)";
const svg = (body: string, h = 160, label = "") =>
  `<svg viewBox="0 0 320 ${h}" role="img" aria-label="${label}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const text = (x: number, y: number, t: string, anchor = "middle") =>
  `<text x="${x}" y="${y}" fill="currentColor" stroke="none" font-size="12" text-anchor="${anchor}">${t}</text>`;

export const figLines = svg(
  `<path d="M20 40H140"/><path d="M20 80 Q80 20 140 80"/><path d="M20 120c20-30 40 30 60 0s40 30 60 0" stroke="${A}"/>` +
    `<path d="M185 40l10 0m12 0l10 0m12 0l10 0m12 0l10 0m12 0l10 0" opacity=".5"/>${text(245, 70, "a trompicones")}<path d="M185 105C220 92 260 92 295 105" stroke="${A}" stroke-width="4"/>${text(240, 135, "de un solo movimiento")}`,
  150,
  "Línea a trompicones frente a línea de un solo movimiento",
);

export const figPressure = svg(
  `<path d="M20 50 C80 30 140 30 300 50" stroke-width="1"/><path d="M20 100c60-30 150-25 280 0-130-8-220-6-280 0z" fill="${A}" stroke="none"/>` +
    `${text(160, 30, "mismo grosor: plano")}${text(160, 135, "grosor que cambia: vivo")}`,
  150,
  "Línea uniforme y línea con presión",
);

export const figShapes = svg(
  `<circle cx="55" cy="70" r="38"/><rect x="125" y="34" width="72" height="72"/><path d="M255 34l40 72h-80z"/>` +
    `${text(55, 135, "esfera")}${text(161, 135, "cubo")}${text(255, 135, "cono")}`,
  150,
  "Círculo, cuadrado y triángulo",
);

export const figConstruction = svg(
  `<circle cx="90" cy="55" r="32" stroke="${A}" opacity=".8"/><ellipse cx="90" cy="115" rx="42" ry="30" stroke="${A}" opacity=".8"/>` +
    `<path d="M58 55c-6 40-8 60-2 72M122 55c8 40 12 55 4 70"/>${text(90, 165, "primero masas simples")}` +
    `<path d="M215 25c-22 10-20 40-6 48-30 6-42 40-30 66 24 8 62 8 82 0 10-28-4-60-30-66 16-8 16-38-16-48z"/>${text(225, 165, "después el contorno")}`,
  175,
  "Construcción con masas simples y después el contorno",
);

export const figProportion = svg(
  `<path d="M60 20v120" stroke="${A}"/><path d="M50 20h20M50 50h20M50 80h20M50 110h20M50 140h20" stroke="${A}"/>` +
    `<rect x="100" y="20" width="60" height="30"/><rect x="100" y="50" width="90" height="90"/>` +
    `${text(130, 39, "1 unidad")}${text(145, 100, "3 unidades")}${text(260, 85, "se mide con una")}${text(260, 101, "unidad repetida")}`,
  160,
  "Medir usando una unidad repetida",
);

export const figSolids = svg(
  `<path d="M30 60l40-18 40 18v46l-40 18-40-18zM30 60l40 18 40-18M70 78v46"/>` +
    `<ellipse cx="170" cy="45" rx="32" ry="10"/><path d="M138 45v70a32 10 0 0 0 64 0V45"/>` +
    `<circle cx="262" cy="78" r="38"/><ellipse cx="262" cy="78" rx="38" ry="12" opacity=".5"/><ellipse cx="262" cy="78" rx="12" ry="38" opacity=".5"/>`,
  145,
  "Cubo, cilindro y esfera con sus líneas de volumen",
);

export const figValues = svg(
  ["#f2f2f2", "#c4c4c4", "#8f8f8f", "#585858", "#202020"]
    .map((c, i) => `<rect x="${20 + i * 56}" y="25" width="56" height="56" fill="${c}" stroke="none"/>`)
    .join("") + `<rect x="20" y="25" width="280" height="56"/>${text(48, 105, "luz")}${text(160, 105, "medio")}${text(272, 105, "sombra")}`,
  120,
  "Escala de cinco valores de claro a oscuro",
);

export const figLight = svg(
  `<defs><radialGradient id="sg" cx=".32" cy=".3" r=".8"><stop offset="0" stop-color="#fff"/><stop offset=".55" stop-color="#9a9a9a"/><stop offset=".85" stop-color="#3c3c3c"/><stop offset="1" stop-color="#6a6a6a"/></radialGradient></defs>` +
    `<ellipse cx="196" cy="128" rx="70" ry="12" fill="#000" opacity=".28" stroke="none"/><circle cx="150" cy="78" r="50" fill="url(#sg)" stroke="none"/>` +
    `<circle cx="50" cy="28" r="10" fill="#ffd34d" stroke="none"/><path d="M62 36l38 20" stroke="${A}"/>` +
    `${text(50, 56, "luz")}${text(265, 60, "sombra propia")}${text(285, 128, "sombra", "middle")}${text(285, 143, "proyectada")}`,
  155,
  "Esfera con luz, sombra propia y sombra proyectada",
);

export const figNegative = svg(
  `<rect x="60" y="15" width="200" height="130" fill="${A}" opacity=".25" stroke="none"/><path d="M135 145v-40c-24-6-30-60 25-64 55 4 49 58 25 64v40z" fill="currentColor" stroke="none"/>` +
    `${text(160, 165, "también se dibuja el hueco que rodea al objeto")}`,
  170,
  "Figura positiva y espacio negativo",
);
