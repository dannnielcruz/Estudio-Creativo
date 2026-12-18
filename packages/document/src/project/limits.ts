/** Límites al abrir un proyecto: protegen contra archivos dañados o malintencionados (bombas de descompresión, etc.). */
export const LIMITS = {
  /** lado máximo del lienzo (igual que `clampSize`) */
  docSide: 16384,
  docArea: 16384 * 16384,
  /** lado máximo de una imagen embebida */
  imageSide: 32768,
  imageArea: 2 ** 29,
  layers: 5000,
  artboards: 1000,
  assets: 5000,
  media: 5000,
  tracks: 256,
  clipsTotal: 100_000,
  comps: 500,
  subpathNodes: 500_000,
  uiNodes: 200_000,
  textLength: 1_000_000,
  stringLength: 10_000,
  /** profundidad y número de valores del JSON del documento */
  jsonDepth: 64,
  jsonValues: 8_000_000,
  /** paquete zip */
  zipEntries: 20_000,
  manifestBytes: 8 * 1024 * 1024,
  documentBytes: 256 * 1024 * 1024,
  assetBytes: 512 * 1024 * 1024,
  mediaBytes: 2 * 1024 * 1024 * 1024,
  zipTotalBytes: 3 * 1024 * 1024 * 1024,
  /** lo máximo de medios que se incluyen al guardar (todo vive en memoria durante el empaquetado) */
  writeMediaBytes: 1024 * 1024 * 1024,
} as const;
