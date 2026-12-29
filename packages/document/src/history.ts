/** Quién hizo un cambio. Ausente = la persona, desde la interfaz. */
export interface HistoryAuthor { kind: "agent"; id: string; name: string }
export interface HistoryEntry<T> { label: string; state: T; author?: HistoryAuthor }

/** Snapshot-based undo/redo. States are immutable, so snapshots share structure. */
export class History<T> {
  private entries: HistoryEntry<T>[];
  private index: number;
  constructor(initial: T, label = "Inicio", private limit = 100) {
    this.entries = [{ label, state: initial }];
    this.index = 0;
  }
  get current(): T { return this.entries[this.index].state; }
  get position(): number { return this.index; }
  get list(): readonly HistoryEntry<T>[] { return this.entries; }
  get canUndo(): boolean { return this.index > 0; }
  get canRedo(): boolean { return this.index < this.entries.length - 1; }

  push(state: T, label: string, author?: HistoryAuthor): T {
    if (state === this.current) return state;
    this.entries = this.entries.slice(0, this.index + 1);
    this.entries.push(author ? { label, state, author } : { label, state });
    if (this.entries.length > this.limit) this.entries.shift();
    this.index = this.entries.length - 1;
    return state;
  }
  undo(): T { if (this.canUndo) this.index--; return this.current; }
  redo(): T { if (this.canRedo) this.index++; return this.current; }
  jump(i: number): T { this.index = Math.max(0, Math.min(this.entries.length - 1, i)); return this.current; }
  reset(state: T, label = "Inicio") { this.entries = [{ label, state }]; this.index = 0; }
}
