import type { StudioDocument } from "./types";
import { pruneAssets } from "./document";
import { InvalidFileError, NewerVersionError, isRec, validateDocument } from "./project/check";

export { InvalidFileError, NewerVersionError };

export const FILE_FORMAT = "estudio";
/** Versión del paquete `.estudio` actual (zip con manifest). Ver `project/package.ts`. */
export const FILE_VERSION = 63;
/** Versión más antigua del paquete zip que esta app sabe abrir (se migra al guardar). v4 → v5: `brand` y `content` (opcionales). v5 → v6: máscaras de capa y recorte (`mask`, `clip`, opcionales); sin cambios de estructura. v6 → v7: estilos de capa (`fx`, opcional). v7 → v8: texto con `lineHeight`, `letterSpacing`, `underline` y `rotation` (opcionales). v8 → v9: auto layout de UI con `wrap` y `counterGap` (opcionales). v9 → v10: guías de alineación (`guides`, opcional). v10 → v11: capas de ajuste (`adjustsBelow`, opcional). v11 → v12: giro no destructivo de capas de pintura (`rotation`, opcional). v12 → v13: objetos inteligentes (`smart`, opcional). v13 → v14: velocidad de clip de video (`speed`, opcional). v14 → v15: mates de pista de Motion (`matte`, opcional). v15 → v16: texto sobre trazado (`pathId`, `pathOffset`, opcionales). v16 → v17: efectos animables de Motion (propiedades `blur`, `shadow*` en las pistas). v17 → v18: pistas de subtítulos (`subtitles`, opcional). v18 → v19: LUT de color de Video (`timeline.luts`, `lut` del clip, opcionales). v19 → v20: modos de color de UI (`styles.modes`, `activeMode`, `modes` por estilo y `mode` por nodo). v20 → v21: modo de color del documento (`colorMode`, opcional). v21 → v22: objetos inteligentes vinculados (`link`, opcional). v35 → v36: ajustes del proyecto (`setup`: unidades, resolución, sangrado, audio) y fps de 23,976/29,97/59,94; todo opcional. v36 → v37 (redes): carrusel con texto de publicación, texto alternativo, elementos que cruzan y maestra (`content.carousels`, opcionales). La v37 incluye también la maqueta de perfil y los campos de calendario de cada publicación. v37 → v38: tiempos por palabra de los subtítulos (`words`, opcional). v38 → v39: efectos de reel del clip (`caption`, `enter`, `loop`, `beats` y transiciones nuevas, opcionales) v39 → v40: guion de voz (`voice`), pista de voz y atenuación (`timeline.duckDb`, `voice` de pista, `speech` y `words` en clips de audio). Todo opcional. v40 → v41: tipografías del proyecto dentro del paquete (`fonts/`, opcional); el documento no cambia. v41 → v42: tamaño del degradado (`scale`), colores y degradados apilados (`fx.overlays`) y estilos por tramo de texto (`runs`). Todo opcional. v42 → v43: ajustes `levels`, `gradientMap`, `selective` y `replaceColor`; formas de UI línea, flecha, polígono y estrella (`shape`) y esquinas por separado (`corners`). Todo opcional. v43 → v44: efectos de Motion de brillo, tinte, ruido y ondas (propiedades nuevas en las pistas). v44 → v45: efecto de degradado de Motion (`grad*`). v45 → v46: cámara 2.5D (animación `@camera`), profundidad de capa (`z`) y partículas (`particles`) en Motion. Todo opcional. v46 → v47: clips multicámara de Video (`multicam`, opcional). v47 → v48: envoltura, malla de degradado, pintura interactiva y formas generativas en Vector/Motion; secuencias anidadas y seguimiento en Video. Todo opcional. v48 → v49: estilos por tramo (`runs`) en textos de UI/Web y en títulos de Video (opcionales). v49 → v50: ajustes de carácter y párrafo en los textos (`weight`, `caps`, `script`, `scaleX`, `justify`, sangrías…; todo opcional). v50 → v51: estilos de carácter (`charStyles`) y reducción de ruido del audio (`audioFx.denoise`). Todo opcional. v51 → v52: ruedas de color primarias (`adjustments.wheels`, opcional). v52 → v53: repetición de la animación de una capa en Motion (`loop`, opcional). v53 → v54: celdas combinadas en las tablas (`merges`, opcional). v54 → v55: deformación del texto (`warp`, opcional). v55 → v56: malla libre del texto deformado (`warp.mesh`) marcos de texto enlazados (`boxHeight`, `nextFrame`) y pizarra (`board`), opcional. v56 → v57: presentaciones y manual de marca (`content.decks`, opcional). v57 → v58: máscara automática en ajustes locales (`local[].kind "mask"`) y tintas exactas de impresión (`print`), opcionales. v58 → v59: comentarios y visto bueno (`review`, ADR 0120) y cliente, carpeta y etiquetas (`info`, ADR 0121), opcionales. v59 → v60: marca guardada de origen (`brand.source`) y placa de color de títulos de video (`title.plate`), opcionales. v60 → v61: mezclador de audio por pista y capas de ajuste en Video (`volume`, `pan`, `solo`, `master`, clip `adjust`), opcionales. v61 → v62: trazo de ancho variable (`PathLayer.widths`, ADR 0132), opcional. v62 → v63: huesos en Motion (`comps[].rig`, ADR 0136), opcional. */
export const MIN_PACKAGE_VERSION = 4;
export const FILE_EXTENSION = "estudio";
/** Última versión del formato heredado: un solo JSON con imágenes en base64 (v1–v3). */
export const LEGACY_JSON_VERSION = 3;

export interface StudioFile {
  format: typeof FILE_FORMAT;
  version: number;
  savedAt: number;
  document: StudioDocument;
}

/**
 * JSON plano heredado (v3). Ya NO es el formato de archivo: se conserva para pruebas de migración
 * y como cuerpo intercambiable. Para guardar proyectos usa `writeProjectPackage` (project/package.ts).
 */
export function serializeDocument(doc: StudioDocument): string {
  const file: StudioFile = {
    format: FILE_FORMAT, version: LEGACY_JSON_VERSION, savedAt: Date.now(),
    document: pruneAssets(doc),
  };
  return JSON.stringify(file);
}

/** Lee el JSON heredado (v1–v3), migrando al modelo actual. Lanza `NewerVersionError` si es de una versión posterior. */
export function parseDocument(text: string): StudioDocument {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new InvalidFileError("El archivo no es un proyecto válido.", "not-project"); }
  if (!isRec(raw) || raw.format !== FILE_FORMAT) throw new InvalidFileError("Este archivo no es un proyecto de Estudio Creativo.", "not-project");
  const version = raw.version;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) throw new InvalidFileError("El archivo no indica su versión: está dañado.");
  if (version > LEGACY_JSON_VERSION) throw new NewerVersionError(version, FILE_VERSION);
  if (!isRec(raw.document)) throw new InvalidFileError("El proyecto está dañado: no contiene el documento.");
  return validateDocument(raw.document, version);
}
