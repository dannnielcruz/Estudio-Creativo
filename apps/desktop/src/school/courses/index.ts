import type { Course } from "../types";
import { empieza } from "./empieza";
import { foto } from "./foto";
import { vector } from "./vector";
import { revelado } from "./revelado";
import { vectorizar, video, motion } from "./medios";
import { ui, marca, teoria } from "./diseno";
import { fotoAvanzado, atajos, videoColor } from "./avanzado";
import { vectorAvanzado, revelado2, documento, motion2, tableta } from "./maestria";

import { dibujo4, dibujo5, dibujo6 } from "./dibujoAvanzado";
import { fundamentos } from "./fundamentos";
import { fotografia1, fotografia2, fotografia4 } from "./fotografia";
import { dibujo1, dibujo2, dibujo3 } from "./dibujo";

/** Rutas de la Escuela. Para añadir un curso: crear `courses/<tema>.ts` y registrarlo en su ruta. */
import { videoPro } from "./videoPro";
import { dibujoModo } from "./dibujoModo";
import { video1, video3, video4 } from "./videoRuta";
import { ux1, ux2, portafolio, creativo } from "./uxRuta";

export const TRACKS: { id: string; title: string; blurb: string; courses: Course[] }[] = [
  { id: "inicio", title: "Primeros pasos", blurb: "Conoce la app.", courses: [empieza, atajos, tableta] },
  {
    id: "fundamentos",
    title: "Fundamentos",
    blurb: "Lo que sirve para todo: color, tipografía y composición.",
    courses: [fundamentos, teoria],
  },
  {
    id: "dibujo",
    title: "Dibujo",
    blurb: "Desde la primera línea hasta una ilustración completa.",
    courses: [dibujo1, dibujoModo, dibujo2, dibujo3, dibujo4, dibujo5, dibujo6],
  },
  {
    id: "foto",
    title: "Fotografía y revelado",
    blurb: "Editar, retocar y revelar.",
    courses: [fotografia1, fotografia2, revelado, revelado2, fotografia4, foto, fotoAvanzado],
  },
  {
    id: "video",
    title: "Video y animación",
    blurb: "Montaje, color y movimiento.",
    courses: [video1, video, video3, videoColor, video4, videoPro, motion, motion2],
  },
  {
    id: "ux",
    title: "UX/UI y portafolio",
    blurb: "Entender, diseñar, prototipar y presentar tu trabajo.",
    courses: [ux1, ux2, ui, portafolio],
  },
  {
    id: "diseno",
    title: "Diseño, marca y web",
    blurb: "Fundamentos, vectores, interfaces y publicaciones.",
    courses: [vector, vectorAvanzado, vectorizar, marca, documento],
  },
  { id: "creativo", title: "Pensar como creativo", blurb: "Tener ideas, elegirlas y terminar proyectos.", courses: [creativo] },
];
export const COURSES: Course[] = TRACKS.flatMap((t) => t.courses);

export function findLesson(courseId: string, lessonId: string) {
  const course = COURSES.find((c) => c.id === courseId);
  const lesson = course?.lessons.find((l) => l.id === lessonId);
  return course && lesson ? { course, lesson } : null;
}
export const allLessons = () => COURSES.flatMap((c) => c.lessons.map((lesson) => ({ course: c, lesson })));
