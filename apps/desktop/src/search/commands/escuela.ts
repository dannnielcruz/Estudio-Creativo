import { defineCommands, defineProvider } from "../registry";
import { allLessons } from "../../school/courses";
import { useSchool } from "../../school/schoolStore";
import type { Command } from "../types";
import { isAndroid, useUpdate } from "../../androidUpdate";

const WORDS = "escuela aprender curso cursos leccion tutorial clase maestro profesor ayuda practicar ensenar learn lesson course teach";

defineCommands([
  { id: "app.actualizar", title: "Buscar actualizaciones", hint: "Busca una versión nueva de la app en la tablet", group: "Ajustes", icon: "title", keywords: "actualizar actualizacion version nueva update apk tablet", when: isAndroid, run: () => void useUpdate.getState().check(true) },
  { id: "escuela.abrir", title: "Abrir la escuela", hint: "Cursos guiados para aprender a usar cada espacio", group: "Ajustes", icon: "title", keywords: WORDS, run: () => useSchool.getState().openCatalog() },
  {
    id: "escuela.continuar", title: "Continuar mi curso", hint: "Sigue con la próxima lección pendiente", group: "Ajustes", icon: "title", keywords: `${WORDS} seguir reanudar`,
    run: () => { const s = useSchool.getState(); const n = allLessons().find((x) => !s.done.includes(x.lesson.id)); if (n) s.openIntro(n.course.id, n.lesson.id); else s.openCatalog(); },
  },
]);

defineProvider(() => allLessons().map<Command>(({ course, lesson }) => ({
  id: `escuela.leccion.${lesson.id}`, title: `Lección: ${lesson.title}`, hint: `${course.title} · ${lesson.minutes} min`, group: "Ajustes", icon: "title",
  keywords: `${WORDS} ${course.title} ${lesson.goal}`, run: () => useSchool.getState().openIntro(course.id, lesson.id),
})));
