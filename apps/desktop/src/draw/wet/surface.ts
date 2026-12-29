/** Píxeles de la capa en memoria, leídos por mosaicos solo donde pasa el pincel. RGBA sin premultiplicar. */
export type ReadPixels = (x: number, y: number, width: number, height: number) => Uint8ClampedArray;

export interface Box { x0: number; y0: number; x1: number; y1: number }

export const joinBox = (a: Box | null, b: Box): Box =>
  a ? { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) } : { ...b };

export const TILE = 128;

export class Surface {
  private tiles = new Map<number, Uint8ClampedArray>();
  private cols: number;
  constructor(readonly width: number, readonly height: number, private source: ReadPixels) {
    this.cols = Math.ceil(width / TILE);
  }

  tile(tx: number, ty: number): Uint8ClampedArray {
    const key = ty * this.cols + tx;
    let t = this.tiles.get(key);
    if (!t) {
      const x = tx * TILE, y = ty * TILE;
      const w = Math.min(TILE, this.width - x), h = Math.min(TILE, this.height - y);
      const src = this.source(x, y, w, h);
      t = new Uint8ClampedArray(TILE * TILE * 4);
      for (let row = 0; row < h; row++) t.set(src.subarray(row * w * 4, (row + 1) * w * 4), row * TILE * 4);
      this.tiles.set(key, t);
    }
    return t;
  }

  /** Copia la zona (dentro de la capa) a `out`, que mide `w`×`h`. */
  copy(x: number, y: number, w: number, h: number, out: Uint8ClampedArray) {
    for (let row = 0; row < h; ) {
      const ty = Math.floor((y + row) / TILE), oy = y + row - ty * TILE, rows = Math.min(h - row, TILE - oy);
      for (let col = 0; col < w; ) {
        const tx = Math.floor((x + col) / TILE), ox = x + col - tx * TILE, cols = Math.min(w - col, TILE - ox);
        const t = this.tile(tx, ty);
        for (let r = 0; r < rows; r++) {
          const from = ((oy + r) * TILE + ox) * 4;
          out.set(t.subarray(from, from + cols * 4), ((row + r) * w + col) * 4);
        }
        col += cols;
      }
      row += rows;
    }
  }

  /** Olvida los cambios: se vuelve a leer la capa. */
  reset() { this.tiles.clear(); }
}

/** Lo que el lienzo necesita de un pincel húmedo, sea agua u óleo. Coordenadas de la capa. */
export interface WetStroke {
  /** Pinta un tramo; `lane` separa los reflejos de la simetría. Devuelve la zona cambiada. */
  segment(lane: number, from: { x: number; y: number }, to: { x: number; y: number }, size: number, pressure: number): Box | null;
  /** Deja que la pintura siga moviéndose (solo el agua). Devuelve la zona cambiada. */
  flow(): Box | null;
  /** Al soltar: termina de extenderse. Devuelve las zonas que haya que rehacer. */
  finish(): Box[];
  /** Píxeles finales de la zona, sin premultiplicar. */
  read(x: number, y: number, w: number, h: number, out: Uint8ClampedArray): void;
  /** Descarta el trazo (p. ej. para redibujarlo como forma corregida). */
  reset(): void;
}
