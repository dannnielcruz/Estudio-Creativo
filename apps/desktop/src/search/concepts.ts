import { norm, stem } from "./text";

/**
 * Red de conceptos: cada línea agrupa palabras que significan casi lo mismo (español, inglés y jerga de otras apps).
 * Si la persona escribe una, el buscador también reconoce las demás (con un peso algo menor que la palabra exacta).
 * Para añadir más, basta con agregar una línea; no hay que tocar nada más.
 */
const GROUPS: string[] = [
  "fondo background backdrop trasfondo",
  "quitar remover eliminar borrar suprimir delete remove erase cut sacar",
  "transparente transparencia transparent alpha alfa opacidad opacity invisible",
  "recortar recorte cortar crop trim cut cutout silueta",
  "persona sujeto subject person figura cutout",
  "selecciona seleccionar seleccion select selection marquee",
  "lazo lasso poligono freeform",
  "varita wand magic magica autoseleccion",
  "mascara mask mascaras capa-mascara layermask",
  "capa layer capas layers nivel",
  "ajuste ajustes adjustment adjust correccion corregir",
  "brillo brightness luminosidad luz exposicion exposure claridad clara oscura iluminar aclarar brighter darker subexpuesta sobreexpuesta",
  "contraste contrast",
  "color colour tono hue matiz saturacion saturation tinte tint",
  "curvas curves levels niveles",
  "blanco-negro blancoynegro grayscale gris grises monocromo bn bw mono desaturar desaturate",
  "invertir invert inverso negativo negative reverse",
  "desenfoque desenfocar blur difuminar difuminado borroso suavizar gaussian gaussiano",
  "enfocar nitidez sharpen sharpness enfoque nitido unsharp",
  "ruido noise grano grain",
  "pixelar pixelate mosaico mosaic pixel",
  "posterizar posterize cartel niveles",
  "umbral threshold",
  "texto text tipografia fuente font type typography letra letras escribir write",
  "forma shape figura rectangulo rectangle elipse ellipse circulo circle poligono",
  "pluma pen bezier trazado path vector curva curve nodo node ancla anchor",
  "dibujar draw pintar paint pincel brush brocha",
  "borrador eraser goma borrar",
  "clonar clone sello stamp copiar-pixeles retocar retouch reparar heal parche patch curar",
  "difuminar smudge dedo manchar untar",
  "esquivar dodge quemar burn aclarar oscurecer lighten darken",
  "degradado gradient gradiente",
  "bote relleno fill bucket pintura-bote rellenar",
  "cuentagotas eyedropper pipeta muestra sample picker color-picker",
  "zoom acercar alejar ampliar aumentar lupa magnify",
  "mano hand pan desplazar mover-vista scroll",
  "mover move arrastrar drag reubicar trasladar",
  "voltear flip espejo mirror reflejar",
  "girar rotar rotate rotacion gira inclinar tilt",
  "escalar escala scale redimensionar resize tamano size cambiar-tamano grande grandes agrandar bigger larger enlarge ampliar aumentar",
  "lienzo canvas mesa artboard",
  "recortar-lienzo crop-canvas",
  "exportar export guardar-como descargar download sacar",
  "guardar save grabar",
  "abrir open cargar load importar import traer",
  "deshacer undo revertir revert atras",
  "rehacer redo",
  "duplicar duplicate copiar copy clonar-capa",
  "pegar paste",
  "ocultar hide esconder mostrar show ver",
  "bloquear lock candado",
  "agrupar group agrupar-capas",
  "alinear align alineacion distribuir distribute centrar center",
  "reglas rulers guias guides regla guia cuadricula grid rejilla",
  "imán snap iman magnetico",
  "cmyk imprenta impresion print offset cuatricromia separacion",
  "icc perfil profile",
  "pdf imprenta sangrado bleed marcas-de-corte",
  "ia ai inteligencia-artificial generar generate generativo imagen-ia dalle stability prompt",
  "expandir expand outpaint ampliar-imagen",
  "vectorizar vectorize trace trazar autotrace calcar vectoriza",
  "objeto-inteligente smart-object smartobject inteligente vinculado linked",
  "rasterizar rasterize aplanar flatten",
  "filtro filters filtros filter efecto effect efectos effects",
  "sombra shadow sombras drop-shadow",
  "resplandor glow brillo-exterior outerglow",
  "trazo stroke contorno outline borde border",
  "estilo style estilos styles estilos-de-capa layerstyle",
  "oscuro dark noche night modo-oscuro darkmode",
  "claro light dia modo-claro lightmode",
  "tema theme apariencia appearance",
  "enfoque focus concentracion zen distraction minimal",
  "panel panels paneles lateral sidebar",
  "inicio home principal start portada menu-principal",
  "proyecto project documento document archivo file",
  "nuevo new crear create nueva empezar start",
  "video pelicula film clip clips edicion-de-video premiere finalcut linea-de-tiempo timeline montaje",
  "animacion animation animar animate motion movimiento aftereffects keyframe fotograma",
  "diseno design interfaz interface ui ux app web sitio website figma prototipo prototype",
  "marca brand identidad identity paleta palette colores swatches logo",
  "redes social instagram facebook tiktok story reels publicacion post",
  "icono icon iconos icons app-icon",
  "revelar develop revelado lightroom raw foto photo fotografia",
  "calidad quality compresion compress comprimir peso ligero",
  "liquify licuar deformar warp distorsion distort mover-pixeles empujar",
  "relleno-segun-contenido content-aware contentaware inteligente",
  "texto-en-trazado text-on-path",
  "subtitulos subtitles captions srt",
  "velocidad speed rapido lento slow fast camara-lenta slowmo",
  "lut look grading colorgrade etalonaje",
];

const index = new Map<string, Set<number>>();
GROUPS.forEach((line, i) => {
  for (const raw of line.split(/\s+/)) {
    for (const part of [raw, ...raw.split("-")]) {
      const w = norm(part).replace(/\s/g, ""); if (!w) continue;
      for (const k of [w, stem(w)]) { if (!index.has(k)) index.set(k, new Set()); index.get(k)!.add(i); }
    }
  }
});

/** Conceptos a los que pertenece una palabra (vacío si no está en la red). */
export function conceptsOf(word: string): Set<number> {
  return index.get(word) ?? index.get(stem(word)) ?? new Set();
}

/** Para pruebas: ¿comparten concepto estas dos palabras? */
export const related = (a: string, b: string) => { const x = conceptsOf(norm(a)); for (const c of conceptsOf(norm(b))) if (x.has(c)) return true; return false; };
