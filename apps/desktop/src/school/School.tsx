import { useEffect } from "react";
import { COURSES, findLesson, TRACKS } from "./courses";
import { useSchool } from "./schoolStore";
import { workspaceById } from "../workspaces";
import { useTouch } from "../touch/touchStore";
import { Icon } from "../components/Icon";
import "./school.css";

/** Catálogo de cursos y pantalla de teoría de cada lección. */
export function School() {
  const { view, intro, done, last, close, openIntro, start, reset } = useSchool();
  const isTouch = useTouch((s) => s.isTouch);
  useEffect(() => {
    if (view === "closed") return;
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (view === "intro") useSchool.getState().openCatalog();
        else close();
      }
    };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, [view, close]);
  if (view === "closed") return null;

  if (view === "intro" && intro) {
    const f = findLesson(intro.courseId, intro.lessonId);
    if (!f) return null;
    const { course, lesson } = f;
    return (
      <div
        className="school"
        role="dialog"
        aria-label={`Lección: ${lesson.title}`}
        data-testid="school-intro"
        style={{ ["--ws" as string]: accent(course.space) }}
      >
        <div className="school-inner" key="intro" data-view="intro">
          <button className="btn sm" onClick={() => useSchool.getState().openCatalog()}>
            ← Cursos
          </button>
          <header className="school-head">
            <small>
              {course.title} · {lesson.minutes} min
            </small>
            <h1>{lesson.title}</h1>
            <p>{lesson.goal}</p>
          </header>
          <div className="school-theory">
            {lesson.theory.map((t) => (
              <article key={t.title} className="school-card">
                <h3>{t.title}</h3>
                {t.figure && <div className="school-fig" dangerouslySetInnerHTML={{ __html: t.figure }} />}
                {t.body.map((p, i) => (
                  <p key={i}>{p}</p>
                ))}
                {t.tip && (
                  <p className="tip">
                    <b>Consejo.</b> {t.tip}
                  </p>
                )}
              </article>
            ))}
          </div>
          <section className="school-card">
            <h3>Qué harás ({lesson.steps.length} pasos)</h3>
            <ol className="school-steps">
              {lesson.steps.map((s) => (
                <li key={s.id}>{(isTouch && s.sayTouch) || s.say}</li>
              ))}
            </ol>
          </section>
          <div className="row">
            <button className="btn primary" onClick={() => void start(course.id, lesson.id)} data-testid="school-start">
              <Icon name="play" size={16} /> Empezar práctica
            </button>
          </div>
        </div>
      </div>
    );
  }

  const total = COURSES.reduce((n, c) => n + c.lessons.length, 0);
  const next = COURSES.flatMap((c) => c.lessons.map((l) => ({ c, l }))).find((x) => !done.includes(x.l.id));
  const resume = last ? COURSES.flatMap((c) => c.lessons.map((l) => ({ c, l }))).find((x) => x.l.id === last) : null;
  return (
    <div className="school" role="dialog" aria-label="Escuela" data-testid="school">
      <div className="school-inner" key="catalog" data-view="catalog">
        <div className="row spread">
          <h1>Escuela</h1>
          <button className="icon-btn" onClick={close} aria-label="Cerrar escuela">
            <Icon name="x" />
          </button>
        </div>
        <p className="school-sub">
          Aprende practicando dentro de la app. Cada lección te explica la idea, abre un archivo de práctica y te guía paso a paso.{" "}
          {done.length} de {total} lecciones completadas.
        </p>
        <div className="school-bar" aria-hidden>
          <i style={{ width: `${(100 * done.length) / Math.max(1, total)}%` }} />
        </div>
        {(next || resume) && (
          <div className="row">
            {next && (
              <button className="btn primary" onClick={() => openIntro(next.c.id, next.l.id)} data-testid="school-continue">
                {done.length ? "Continuar" : "Empezar"}: {next.l.title}
              </button>
            )}
            {done.length > 0 && (
              <button className="btn sm" onClick={reset}>
                Reiniciar progreso
              </button>
            )}
          </div>
        )}
        {TRACKS.map((tr) => (
          <section key={tr.id} className="school-track" aria-label={tr.title} data-testid={`track-${tr.id}`}>
            <h2 className="school-track-title">{tr.title}</h2>
            <p className="school-track-sub">{tr.blurb}</p>
            <div className="school-courses">
              {tr.courses.map((c) => {
                const n = c.lessons.filter((l) => done.includes(l.id)).length;
                return (
                  <section
                    key={c.id}
                    className="school-course"
                    data-testid={`course-${c.id}`}
                    style={{ ["--ws" as string]: accent(c.space) }}
                  >
                    <header>
                      <span className="dot" />
                      <div>
                        <h2>{c.title}</h2>
                        <small>
                          {c.level} · {n}/{c.lessons.length}
                        </small>
                      </div>
                    </header>
                    <p>{c.blurb}</p>
                    <ul>
                      {c.lessons.map((l) => (
                        <li key={l.id}>
                          <button className="lesson" onClick={() => openIntro(c.id, l.id)} data-testid={`lesson-${l.id}`}>
                            <span className={"chk" + (done.includes(l.id) ? " on" : "")}>
                              {done.includes(l.id) && <Icon name="check" size={12} />}
                            </span>
                            <span className="nm">{l.title}</span>
                            <small>{l.minutes} min</small>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

const accent = (s: string) => (s === "general" ? "var(--accent, #7c5cff)" : `var(--ws-${workspaceById(s as never).id})`);
