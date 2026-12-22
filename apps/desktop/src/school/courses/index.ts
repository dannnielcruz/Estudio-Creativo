import type { Course } from "../types";
import { empieza } from "./empieza";
import { foto } from "./foto";
import { vector } from "./vector";
import { revelado } from "./revelado";
import { vectorizar, video, motion } from "./medios";
import { ui, marca, teoria } from "./diseno";
import { fotoAvanzado, atajos, videoColor } from "./avanzado";
import { vectorAvanzado, revelado2, documento, motion2, tableta } from "./maestria";

/** Para añadir un curso: crear `courses/<tema>.ts` y registrarlo aquí. */
export const COURSES: Course[] = [
  empieza,
  foto,
  vector,
  revelado,
  vectorizar,
  video,
  motion,
  ui,
  marca,
  teoria,
  fotoAvanzado,
  videoColor,
  atajos,
  vectorAvanzado,
  revelado2,
  motion2,
  documento,
  tableta,
];

export function findLesson(courseId: string, lessonId: string) {
  const course = COURSES.find((c) => c.id === courseId);
  const lesson = course?.lessons.find((l) => l.id === lessonId);
  return course && lesson ? { course, lesson } : null;
}
export const allLessons = () => COURSES.flatMap((c) => c.lessons.map((lesson) => ({ course: c, lesson })));
