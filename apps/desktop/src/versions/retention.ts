import type { VersionInfo } from "./store";

const DAY = 86_400_000;
/** Versiones automáticas que se guardan del último día, por proyecto. */
const RECENT_MAX = 40;
const OLD_DAYS = 30;

type Row = Pick<VersionInfo, "id" | "docId" | "at" | "kind" | "bytes" | "assets">;

/**
 * Qué versiones borrar. Primero por antigüedad: del último día, las 40 más nuevas; después, una por día durante
 * 30 días. Las que la persona nombró no caducan. Si aun así no caben en `budget`, se van las automáticas más
 * antiguas y, al final, las nombradas. La más nueva de cada proyecto y `protect` no se tocan.
 */
export function planPrune(all: Row[], o: { now: number; budget: number; protect?: string }): string[] {
  const drop = new Set<string>();
  const newest = new Set<string>();
  const byDoc = new Map<string, Row[]>();
  for (const v of all) byDoc.set(v.docId, [...(byDoc.get(v.docId) ?? []), v]);
  for (const list of byDoc.values()) {
    list.sort((a, b) => b.at - a.at);
    newest.add(list[0].id);
    let recent = 0;
    const days = new Set<string>();
    for (const v of list) {
      if (v.kind === "manual") continue;
      const age = o.now - v.at;
      if (age <= DAY) { if (++recent > RECENT_MAX) drop.add(v.id); continue; }
      const day = new Date(v.at).toDateString();
      if (age > OLD_DAYS * DAY || days.has(day)) drop.add(v.id);
      days.add(day);
    }
  }
  const safe = (v: Row) => newest.has(v.id) || v.id === o.protect;
  for (const id of drop) { const v = all.find((x) => x.id === id)!; if (safe(v)) drop.delete(id); }

  // Espacio: cada imagen cuenta mientras alguna versión viva la use.
  const uses = new Map<string, { n: number; size: number }>();
  let total = 0;
  for (const v of all) {
    if (drop.has(v.id)) continue;
    total += v.bytes;
    for (const a of Object.values(v.assets)) {
      const u = uses.get(a.hash);
      if (u) u.n++;
      else { uses.set(a.hash, { n: 1, size: a.size }); total += a.size; }
    }
  }
  const candidates = all.filter((v) => !drop.has(v.id) && !safe(v)).sort((a, b) => Number(a.kind === "manual") - Number(b.kind === "manual") || a.at - b.at);
  for (const v of candidates) {
    if (total <= o.budget) break;
    drop.add(v.id);
    total -= v.bytes;
    for (const a of Object.values(v.assets)) { const u = uses.get(a.hash)!; if (--u.n === 0) total -= u.size; }
  }
  return [...drop];
}
