import { describe, expect, it } from "vitest";
import { createCarousel, createDocument, projectDrafts, scheduleDraft, updateProfilePost } from "@estudio/document";
import { diffNotices, planNotices } from "./notifyPlan";

const scheduled = () => {
  const d = createCarousel(createDocument({ name: "p", width: 100, height: 100 }), { slides: 3 }).doc;
  return scheduleDraft(d, projectDrafts(d)[0], "2031-03-14T18:30");
};

describe("recordatorios programados en Android", () => {
  it("programa lo futuro y nada de lo pasado o publicado", () => {
    const s = scheduled();
    expect(planNotices(s.doc, new Date(2031, 0, 1))).toMatchObject([{ at: new Date(2031, 2, 14, 18, 30).getTime(), body: "Publicar en Instagram a las 18:30" }]);
    expect(planNotices(s.doc, new Date(2032, 0, 1))).toEqual([]);
    expect(planNotices(updateProfilePost(s.doc, s.id, { status: "publicada" }), new Date(2031, 0, 1))).toEqual([]);
  });

  it("solo cambia lo que cambió", () => {
    const s = scheduled();
    const now = new Date(2031, 0, 1);
    const first = diffNotices({}, planNotices(s.doc, now));
    expect([first.add.length, first.cancel.length]).toEqual([1, 0]);
    const same = diffNotices(first.next, planNotices(s.doc, now));
    expect([same.add.length, same.cancel.length]).toEqual([0, 0]);
    const moved = diffNotices(first.next, planNotices(updateProfilePost(s.doc, s.id, { at: "2031-03-15T10:00" }), now));
    expect([moved.add.length, moved.cancel.length]).toEqual([1, 1]);
    const gone = diffNotices(first.next, []);
    expect(gone.cancel).toEqual([first.add[0].id]);
    expect(gone.next).toEqual({});
  });
});
