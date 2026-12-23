import { describe, expect, it } from "vitest";
import { createDocument, newAsset } from "./document";
import {
  addImportedPost, createCarousel, dueReminders, headline, monthGrid, postTitle, postsToIcs, profileOf, projectDrafts, scheduleDraft, scheduledPosts,
  setPostText, shiftMonth, contentOf, unschedulePost, updateProfilePost,
} from "./content";
import { parseDocument, serializeDocument } from "./serialize";

const base = () => createCarousel(createDocument({ name: "p", width: 100, height: 100 }), { slides: 3 }).doc;

describe("calendario de contenido", () => {
  it("programar un borrador usa una sola publicación, la misma de la cuadrícula", () => {
    const d = base();
    const [draft] = projectDrafts(d);
    const a = scheduleDraft(d, draft, "2026-12-30T10:00");
    expect(profileOf(a.doc).posts).toHaveLength(1);
    const again = scheduleDraft(a.doc, projectDrafts(a.doc)[0], "2027-01-02T09:30");
    expect(profileOf(again.doc).posts).toHaveLength(1);
    expect(scheduledPosts(again.doc)[0]).toMatchObject({ at: "2027-01-02T09:30", status: "programada", remind: 0, network: "instagram" });
  });

  it("el texto de un carrusel no se duplica", () => {
    const d = base();
    const s = scheduleDraft(d, projectDrafts(d)[0], "2026-12-30T10:00");
    const t = setPostText(s.doc, s.id, { caption: "Hola" });
    expect(contentOf(t).carousels[0].caption).toBe("Hola");
    expect(profileOf(t).posts[0].caption).toBeUndefined();
  });

  it("avisos: a la hora, no antes, no si está publicada ni con más de un día de atraso", () => {
    const d = base();
    const s = scheduleDraft(d, projectDrafts(d)[0], "2026-12-30T10:00");
    expect(dueReminders(s.doc, new Date(2026, 11, 30, 9, 59))).toHaveLength(0);
    expect(dueReminders(s.doc, new Date(2026, 11, 30, 10, 0))).toHaveLength(1);
    expect(dueReminders(s.doc, new Date(2027, 0, 2))).toHaveLength(0);
    expect(dueReminders(updateProfilePost(s.doc, s.id, { status: "publicada" }), new Date(2026, 11, 30, 10, 1))).toHaveLength(0);
    expect(dueReminders(unschedulePost(s.doc, s.id), new Date(2026, 11, 30, 10, 1))).toHaveLength(0);
  });

  it("el .ics lleva hora local, alarma y líneas cortas", () => {
    const d = base();
    let s = scheduleDraft(d, projectDrafts(d)[0], "2026-12-30T10:00");
    let doc = setPostText(s.doc, s.id, { caption: "Uno, dos; tres\ncuatro " + "ñ".repeat(120) });
    doc = updateProfilePost(doc, s.id, { remind: 60 });
    const ics = postsToIcs(doc, scheduledPosts(doc), new Date(0));
    expect(ics).toContain("DTSTART:20261230T100000\r\n");
    expect(ics).toContain("TRIGGER:-PT60M");
    expect(ics.replace(/\r\n /g, "")).toContain("Uno\\, dos\\; tres\\ncuatro");
    for (const l of ics.split("\r\n")) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
  });

  it("se guarda y se reabre; datos raros se descartan", () => {
    const d = addImportedPost(base(), newAsset("data:image/png;base64,AAAA", 10, 10, "image/png")).doc;
    const id = profileOf(d).posts[0].id;
    let doc = updateProfilePost(d, id, { at: "2026-12-30T10:00", network: "tiktok", status: "lista", remind: 10, caption: "c", hashtags: "a b" });
    expect(profileOf(parseDocument(serializeDocument(doc))).posts[0]).toMatchObject({ at: "2026-12-30T10:00", network: "tiktok", status: "lista", remind: 10, caption: "c", hashtags: "a b" });
    doc = updateProfilePost(doc, id, { at: "mañana", network: "nada" as never, status: "x" as never, remind: NaN });
    const back = profileOf(parseDocument(serializeDocument(doc))).posts[0];
    expect([back.at, back.network, back.status, back.remind]).toEqual([undefined, undefined, undefined, undefined]);
  });

  it("título y mes", () => {
    const d = base();
    expect(postTitle(d, { kind: "carrusel", carouselId: contentOf(d).carousels[0].id })).toBe(headline(d, d.artboards.find((a) => a.id === contentOf(d).carousels[0].slideIds[0])!));
    expect(postTitle(d, { kind: "carrusel", carouselId: contentOf(d).carousels[0].id })).not.toBe("Carrusel");
    const g = monthGrid("2026-12");
    expect(g[0]).toBe("2026-11-30");
    expect(g).toContain("2026-12-31");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
  });
});
