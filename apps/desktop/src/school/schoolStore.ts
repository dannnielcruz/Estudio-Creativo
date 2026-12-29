import { useImportedBrushes } from "../draw/abrBrushes";
import { useVideo } from "../video/videoStore";
import { useDraw } from "../draw/drawStore";
import { useTimelapse } from "../draw/timelapse";
import { fitBesideTeacher } from "./fitView";
import { create } from "zustand";
import { createDocument } from "@estudio/document";
import { useApp } from "../store";
import { useShortcuts } from "../shortcuts/dialogStore";
import { useTransform } from "../transformOps";
import { useVector } from "../vectorStore";
import { useDevelop } from "../developStore";
import { useTouch } from "../touch/touchStore";
import { COURSES, findLesson } from "./courses";
import type { Lesson, StepCtx } from "./types";

const KEY = "estudio.school";
interface Saved {
  done: string[];
  last: string | null;
  side: "left" | "right";
}
const load = (): Saved => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "{}");
    return { done: Array.isArray(v.done) ? v.done : [], last: v.last ?? null, side: v.side === "right" ? "right" : "left" };
  } catch {
    return { done: [], last: null, side: "left" };
  }
};
const save = (s: Saved) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* sin almacenamiento: el progreso dura la sesión */
  }
};

export type SchoolView = "closed" | "catalog" | "intro";
interface Run {
  courseId: string;
  lessonId: string;
  step: number;
  finished: boolean;
  collapsed: boolean;
  hintShown: boolean;
  stepDone: boolean;
}

interface SchoolState extends Saved {
  view: SchoolView;
  /** Lección que se está viendo en la pantalla de teoría. */
  intro: { courseId: string; lessonId: string } | null;
  run: Run | null;
  openCatalog(): void;
  close(): void;
  openIntro(courseId: string, lessonId: string): void;
  start(courseId: string, lessonId: string): Promise<void>;
  next(): void;
  prev(): void;
  skip(): void;
  hint(): void;
  exit(): void;
  setSide(s: "left" | "right"): void;
  toggleCollapsed(): void;
  reset(): void;
}

let base: ReturnType<typeof useApp.getState>["doc"] = null;
let baseHist = 0;
let advanceTimer: ReturnType<typeof setTimeout> | undefined;

export const useSchool = create<SchoolState>((set, get) => {
  const persist = () => {
    const { done, last, side } = get();
    save({ done, last, side });
  };
  const enter = (step: number) => {
    base = useApp.getState().doc;
    baseHist = useApp.getState().histIndex;
    set((s) => ({ run: s.run && { ...s.run, step, hintShown: false, stepDone: false } }));
  };
  return {
    ...load(),
    view: "closed",
    intro: null,
    run: null,
    openCatalog() {
      set({ view: "catalog" });
    },
    close() {
      set({ view: "closed", intro: null });
    },
    openIntro(courseId, lessonId) {
      set({ view: "intro", intro: { courseId, lessonId } });
    },
    async start(courseId, lessonId) {
      const found = findLesson(courseId, lessonId);
      if (!found) return;
      const L = found.lesson;
      let doc = createDocument(L.project);
      if (L.setup) doc = await L.setup(doc);
      await useApp.getState().openDocument(doc, L.space);
      if (L.after) await L.after();
      clearTimeout(advanceTimer);
      set({
        view: "closed",
        intro: null,
        run: { courseId, lessonId, step: 0, finished: false, collapsed: false, hintShown: false, stepDone: false },
        last: lessonId,
      });
      persist();
      // Las lecciones de dibujo empiezan con el pincel y sin barras de capa encima del papel.
      if (courseId.startsWith("dibujo")) {
        document.documentElement.dataset.lesson = "dibujo";
        useApp.getState().setTool("brush");
      } else delete document.documentElement.dataset.lesson;
      enter(0);
      settle();
    },
    next() {
      const r = get().run;
      const f = r && findLesson(r.courseId, r.lessonId);
      if (!r || !f) return;
      clearTimeout(advanceTimer);
      if (r.step + 1 >= f.lesson.steps.length) {
        const done = get().done.includes(r.lessonId) ? get().done : [...get().done, r.lessonId];
        set({ done, run: { ...r, finished: true, stepDone: false } });
        persist();
      } else {
        enter(r.step + 1);
        setTimeout(checkStep, 300);
      }
    },
    prev() {
      const r = get().run;
      if (r && r.step > 0) {
        clearTimeout(advanceTimer);
        enter(r.step - 1);
      }
    },
    skip() {
      get().next();
    },
    hint() {
      set((s) => ({ run: s.run && { ...s.run, hintShown: true } }));
    },
    exit() {
      delete document.documentElement.dataset.lesson;
      clearTimeout(advanceTimer);
      set({ run: null });
    },
    setSide(side) {
      set({ side });
      persist();
      settle();
    },
    toggleCollapsed() {
      set((s) => ({ run: s.run && { ...s.run, collapsed: !s.run.collapsed } }));
    },
    reset() {
      set({ done: [], last: null });
      persist();
    },
  };
});

/** Tras abrir el archivo de práctica: encuadra el lienzo fuera de la tarjeta y revisa pasos ya cumplidos. */
function settle() {
  setTimeout(() => {
    fitBesideTeacher();
    checkStep();
  }, 350);
}

/** Evalúa el paso activo contra el estado de la app; si se cumple, lo marca y avanza solo. */
export function checkStep() {
  const { run, next } = useSchool.getState();
  if (!run || run.finished || run.stepDone) return;
  const f = findLesson(run.courseId, run.lessonId);
  const step = f?.lesson.steps[run.step];
  const app = useApp.getState();
  if (!step || !app.doc || !base) return;
  let ok = false;
  try {
    ok = step.done({ app, doc: app.doc, base, baseHist, tool: app.wsUi[app.workspace].tool } satisfies StepCtx);
  } catch {
    ok = false;
  }
  if (!ok) return;
  useSchool.setState({ run: { ...run, stepDone: true } });
  advanceTimer = setTimeout(next, 900);
}

useApp.subscribe(checkStep);
// Algunos pasos dependen de estado fuera del proyecto (atajos, transformación, selección de Vector, Revelado).
useShortcuts.subscribe(checkStep);
useTransform.subscribe(checkStep);
useVector.subscribe(checkStep);
useDevelop.subscribe(checkStep);
useTouch.subscribe(checkStep);
useDraw.subscribe(checkStep);
useTimelapse.subscribe(checkStep);
useVideo.subscribe(checkStep);
useImportedBrushes.subscribe(checkStep);
export { COURSES };
export type { Lesson };
