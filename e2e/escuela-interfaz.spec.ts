import { expect, test, type Page } from "@playwright/test";
import { boot } from "./helpers";

// El maestro señala controles reales: en cada paso, el objetivo (o ☰ / la pestaña del cajón en tablet) existe y se ve.
// Los pasos que solo muestran su control tras la acción del alumno (p. ej. «Aplicar» de la transformación) van en LATE.
const LATE = new Set([
  // aparece cuando ya hay una publicación elegida
  "contenido-calendario/schedule",
  "contenido-calendario/caption",
  "contenido-calendario/publish",
  "foto-transformar/apply",
  "vec-formas/two",
  "vec-alinear/group",
  // aparecen cuando el alumno ya creó el carrusel
  "contenido-carrusel/cross",
  "contenido-carrusel/caption",
  "contenido-carrusel/preview",
  // viven en la vista Perfil, que abre el alumno
  "contenido-perfil/name",
  "contenido-perfil/post",
]);

async function audit(page: Page, touch: boolean) {
  const lessons: { course: string; lesson: string; steps: { id: string; target?: string; via?: string }[] }[] = await page.evaluate(
    async () => {
      const m: any = await import(/* @vite-ignore */ "/src/school/courses/index.ts");
      return m.allLessons().map((x: any) => ({
        course: x.course.id,
        lesson: x.lesson.id,
        steps: x.lesson.steps.map((s: any) => ({ id: s.id, target: s.target, via: s.via })),
      }));
    },
  );
  const missing: string[] = [];
  for (const l of lessons) {
    await page.evaluate(
      async ([c, id]) => {
        const m: any = await import(/* @vite-ignore */ "/src/school/schoolStore.ts");
        await m.useSchool.getState().start(c, id);
      },
      [l.course, l.lesson],
    );
    await page.waitForTimeout(150);
    for (const [i, s] of l.steps.entries()) {
      const key = `${l.lesson}/${s.id}`;
      // El control de dedo solo existe con pantalla táctil.
      if (!touch && key === "tablet-gestos/finger") continue;
      if (LATE.has(key) || (!s.target && !(touch && s.via))) continue;
      const found = await page.evaluate(
        async ([i, target, via, touch]) => {
          const m: any = await import(/* @vite-ignore */ "/src/school/schoolStore.ts");
          const t: any = await import(/* @vite-ignore */ "/src/school/target.ts");
          m.useSchool.setState((st: any) => ({ run: { ...st.run, step: i, stepDone: false } }));
          await new Promise((r) => setTimeout(r, 120));
          return !!t.pulseTarget(target, via, touch);
        },
        [i, s.target, s.via, touch] as const,
      );
      if (!found) missing.push(`${key} → ${s.target ?? "vía " + s.via}`);
    }
  }
  return missing;
}

test("escritorio: todos los objetivos del maestro existen", async ({ page }) => {
  test.setTimeout(180_000);
  const errors = await boot(page);
  expect(await audit(page, false)).toEqual([]);
  expect(errors).toEqual([]);
});

test.describe("tablet", () => {
  test.use({ viewport: { width: 1280, height: 800 }, hasTouch: true });
  test("objetivos, ☰ y cajones existen", async ({ page }) => {
    test.setTimeout(180_000);
    await page.goto("/?tablet=1");
    await page.waitForFunction(() => !!(window as any).__studio);
    expect(await audit(page, true)).toEqual([]);
  });
});
