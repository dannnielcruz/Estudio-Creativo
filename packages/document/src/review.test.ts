import { describe, expect, it } from "vitest";
import {
  FILE_VERSION, addApproval, addComment, addReply, anchorPoint, contentStamp, createDocument, currentApprovals, mergeReview, newShapeLayer, onlyNotes,
  openProject, removeComment, reviewNews, sanitizeInfo, setResolved, validateDocument, visibleComments, writeProjectPackage, type StudioDocument,
} from "./index";

const dani = { name: "Dani" }, jesus = { name: "Jesús" };
const base = (): StudioDocument => ({ ...createDocument({ name: "P", width: 800, height: 600 }), layers: [newShapeLayer({ id: "a", x: 10, y: 20 })] });
const first = () => addComment(base(), { id: "c1", who: dani, text: "Sube el logo", anchor: { space: "foto", layerId: "a", x: 50, y: 60, dx: 40, dy: 40 }, at: 100 });

describe("comentarios", () => {
  it("juntar dos copias no pierde nada y da lo mismo en cualquier orden", () => {
    const doc = first();
    const a = addReply(setResolved(doc, "c1", true, "Dani", 300), "c1", { id: "r1", who: dani, text: "Hecho", at: 250 });
    let b = addReply(doc, "c1", { id: "r2", who: jesus, text: "Falta el margen", at: 200 });
    b = addComment(b, { id: "c2", who: jesus, text: "Otro color", anchor: { space: "vector" }, at: 150 });
    const ab = mergeReview(a.review, b.review)!, ba = mergeReview(b.review, a.review)!;
    expect(ab).toEqual(ba);
    expect(ab.comments.map((c) => c.id)).toEqual(["c1", "c2"]);
    expect(ab.comments[0]!.replies.map((r) => r.id)).toEqual(["r2", "r1"]);
    expect(ab.comments[0]!.resolved?.done).toBe(true);
    expect(mergeReview(ab, a.review)).toEqual(ab);
    expect(reviewNews(a.review, b.review)).toBe(2);
    expect(reviewNews(ab, b.review)).toBe(0);
  });

  it("lo borrado no vuelve al juntar, y lo que otro respondió se conserva", () => {
    const doc = first();
    const mine = removeComment(doc, "c1", undefined, 400);
    const theirs = addReply(doc, "c1", { id: "r1", who: jesus, text: "Ok", at: 500 });
    const c = mergeReview(mine.review, theirs.review)!.comments[0]!;
    expect(c.deleted).toBe(400);
    expect(c.text).toBe("");
    expect(c.replies).toHaveLength(1);
    expect(visibleComments(mine.review)).toHaveLength(0);
    expect(visibleComments(mergeReview(mine.review, theirs.review))).toHaveLength(1);
  });

  it("reabrir después de resolver gana", () => {
    const done = setResolved(first(), "c1", true, "Dani", 300);
    const open = setResolved(done, "c1", false, "Jesús", 400);
    expect(mergeReview(done.review, open.review)!.comments[0]!.resolved).toEqual({ done: false, by: "Jesús", at: 400 });
  });

  it("viaja dentro del .estudio y la huella del diseño no cambia al guardar y abrir", async () => {
    let doc = first();
    const stamp = contentStamp(doc);
    doc = addApproval(doc, { id: "v1", author: "Jesús", at: 1, status: "approved", stamp });
    doc = { ...doc, info: { client: "Café Luna", tags: ["menú"], at: 5 } };
    expect(contentStamp(doc)).toBe(stamp);
    const back = (await openProject((await writeProjectPackage(doc)).bytes)).doc;
    expect(back.review).toEqual(doc.review);
    expect(back.info).toEqual(doc.info);
    expect(contentStamp(back)).toBe(stamp);
    expect(contentStamp({ ...back, layers: [{ ...back.layers[0]!, x: 11 }] })).not.toBe(stamp);
    expect(currentApprovals(back.review).map((a) => a.author)).toEqual(["Jesús"]);
  });

  it("un archivo dañado no rompe la apertura: lo ilegible se descarta", () => {
    const d = validateDocument({ ...base(), review: { comments: [{ id: 1 }, null, { id: "x", author: "A", at: 1, text: "ok" }], approvals: "no" }, info: { client: 4, tags: ["a", "A", ""] } }, FILE_VERSION);
    expect(d.review?.comments.map((c) => c.id)).toEqual(["x"]);
    expect(d.info).toEqual({ tags: ["a"], at: 0 });
    expect(sanitizeInfo({})).toBeUndefined();
  });

  it("la marca sigue a su capa y distingue una anotación de un cambio de diseño", () => {
    const doc = first();
    const c = doc.review!.comments[0]!;
    expect(anchorPoint(c.anchor, [{ id: "a", x: 110, y: 20 }])).toEqual({ x: 150, y: 60 });
    expect(anchorPoint(c.anchor, [])).toEqual({ x: 50, y: 60 });
    expect(onlyNotes(base(), doc)).toBe(false);
    const d = base();
    expect(onlyNotes(d, addComment(d, { id: "z", who: dani, text: "t", anchor: { space: "foto" } }))).toBe(true);
  });
});
