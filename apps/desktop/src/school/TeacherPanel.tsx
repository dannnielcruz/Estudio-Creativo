import { useEffect } from "react";
import { useApp } from "../store";
import { useTouch } from "../touch/touchStore";
import { pulseTarget } from "./target";
import { useSchool } from "./schoolStore";
import { COURSES, allLessons, findLesson } from "./courses";
import { workspaceById } from "../workspaces";
import { Icon } from "../components/Icon";

/** El maestro: tarjeta flotante con el paso actual. No bloquea nada de la app. */
export function TeacherPanel() {
  const { run, side, next, prev, skip, hint, exit, setSide, toggleCollapsed, openCatalog, openIntro, start } = useSchool();
  const workspace = useApp((s) => s.workspace);
  const f = run ? findLesson(run.courseId, run.lessonId) : null;
  const step = f && run && !run.finished ? f.lesson.steps[run.step] : null;

  // Resalta el control del paso con un pulso mientras no se cumpla.
  const isTouch = useTouch((s) => s.isTouch);
  const target = step?.target;
  const via = step?.via;
  const show = !!run && run.hintShown && !run.stepDone;
  useEffect(() => {
    if (!show || (!target && !(isTouch && via))) return;
    let el: Element | null = null;
    const find = () => {
      const n = pulseTarget(target, via, isTouch);
      if (n !== el) {
        el?.classList.remove("school-pulse");
        el = n;
        el?.classList.add("school-pulse");
      }
    };
    find();
    const t = setInterval(find, 500);
    return () => {
      clearInterval(t);
      el?.classList.remove("school-pulse");
    };
  }, [target, via, show, isTouch]);

  if (!run || !f) return null;
  const { lesson, course } = f;
  if (run.collapsed) {
    return (
      <button className={"teacher-pill " + side} onClick={toggleCollapsed} data-testid="teacher-pill">
        <Icon name="sparkle" size={14} /> Maestro · paso {Math.min(run.step + 1, lesson.steps.length)}/{lesson.steps.length}
      </button>
    );
  }
  const wrongSpace = step?.space && step.space !== workspace;

  if (run.finished) {
    const list = allLessons();
    const idx = list.findIndex((x) => x.lesson.id === lesson.id);
    const nxt = list[idx + 1];
    return (
      <aside className={"teacher " + side} role="region" aria-label="Maestro" data-testid="teacher">
        <header>
          <b>¡Lección completa!</b>
          <button className="icon-btn" onClick={exit} aria-label="Cerrar maestro">
            <Icon name="x" size={14} />
          </button>
        </header>
        <h3>{lesson.title}</h3>
        <p className="muted">Lo que practicaste:</p>
        <ul>
          {lesson.recap.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
        <div className="row">
          {nxt && (
            <button className="btn primary sm" onClick={() => void start(nxt.course.id, nxt.lesson.id)} data-testid="teacher-next-lesson">
              Siguiente: {nxt.lesson.title}
            </button>
          )}
          <button
            className="btn sm"
            onClick={() => {
              exit();
              openCatalog();
            }}
          >
            Ver cursos
          </button>
          <button className="btn sm" onClick={() => openIntro(course.id, lesson.id)}>
            Repetir
          </button>
        </div>
      </aside>
    );
  }
  if (!step) return null;
  return (
    <aside
      className={"teacher " + side}
      role="region"
      aria-label="Maestro"
      data-testid="teacher"
      style={{ ["--ws" as string]: `var(--ws-${workspaceById(lesson.space).id})` }}
    >
      <header>
        <small>
          {course.title} · {lesson.title}
        </small>
        <span className="btns">
          <button
            className="icon-btn"
            onClick={() => setSide(side === "left" ? "right" : "left")}
            aria-label="Mover maestro de lado"
            title="Mover de lado"
          >
            <Icon name="swap" size={14} />
          </button>
          <button className="icon-btn" onClick={toggleCollapsed} aria-label="Minimizar maestro" title="Minimizar">
            <Icon name="minus" size={14} />
          </button>
          <button className="icon-btn" onClick={exit} aria-label="Salir de la lección" title="Salir de la lección">
            <Icon name="x" size={14} />
          </button>
        </span>
      </header>
      <div className="dots" aria-hidden>
        {lesson.steps.map((s, i) => (
          <i key={s.id} className={i < run.step ? "done" : i === run.step ? "now" : ""} />
        ))}
      </div>
      <p className="say" data-testid="teacher-say">
        {(isTouch && step.sayTouch) || step.say}
      </p>
      {step.why && <p className="why">{step.why}</p>}
      {wrongSpace && <p className="warn">Este paso es en {workspaceById(step.space!).label}. Cámbialo arriba.</p>}
      {run.hintShown && (
        <p className="hint-box" data-testid="teacher-hint">
          <b>Pista.</b> {(isTouch && step.touch) || step.hint}
        </p>
      )}
      {run.stepDone && (
        <p className="ok" data-testid="teacher-ok">
          <Icon name="check" size={14} /> ¡Bien hecho!
        </p>
      )}
      <div className="row">
        <button className="btn sm" onClick={prev} disabled={run.step === 0}>
          Atrás
        </button>
        <button className="btn sm" onClick={hint} disabled={run.hintShown} data-testid="teacher-hint-btn">
          Pista
        </button>
        <button className="btn sm" onClick={skip} data-testid="teacher-skip">
          {step.manual ? "Listo, siguiente" : "Ya lo hice"}
        </button>
      </div>
    </aside>
  );
}
export { COURSES };
