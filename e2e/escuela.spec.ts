import { expect, test } from "@playwright/test";
import { boot, switchTo, DOC } from "./helpers";

test.describe("escuela", () => {
  test("catálogo → teoría → práctica: el maestro detecta pasos y guarda progreso", async ({ page }) => {
    const errors = await boot(page);
    await page.getByTestId("school-open").click();
    await expect(page.getByTestId("school")).toBeVisible();
    await page.getByTestId("lesson-espacios").click();
    await expect(page.getByTestId("school-intro")).toContainText("Espacios de trabajo");
    await page.getByTestId("school-start").click();
    const say = page.getByTestId("teacher-say");
    await expect(say).toContainText("Vector");
    // La pista resalta el control con un pulso.
    await page.getByTestId("teacher-hint-btn").click();
    await expect(page.locator('[data-ws="vector"].school-pulse')).toBeVisible();
    await switchTo(page, "Vector");
    await expect(page.getByTestId("teacher-ok")).toBeVisible();
    await expect(say).toContainText("Revelado");
    await switchTo(page, "Revelado");
    await expect(say).toContainText("Vuelve a Foto");
    await switchTo(page, "Foto");
    await expect(say).toContainText("Formas");
    await page.evaluate(async (DOC) => {
      const D: any = await import(/* @vite-ignore */ DOC);
      const st = (window as any).__studio.useApp.getState();
      st.commit("Forma", (d: any) => D.addLayer(d, D.newShapeLayer({ x: 50, y: 50, shape: "rect" }), null));
    }, DOC);
    await expect(page.getByTestId("teacher")).toContainText("¡Lección completa!");
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("estudio.school")!).done)).toContain("espacios");
    await page.screenshot({ path: "test-results/escuela-fin.png" });
    await page.getByTestId("teacher-next-lesson").click();
    await expect(page.getByTestId("teacher-say")).toContainText("Ctrl/⌘ K");
    expect(errors).toEqual([]);
  });

  test("«Ya lo hice» avanza, «Atrás» regresa, minimizar y buscador", async ({ page }) => {
    await boot(page);
    await page.keyboard.press("Control+k");
    await page.getByTestId("palette-input").fill("tutorial");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("school")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("school")).toBeHidden();
    await page.getByTestId("home-school").click();
    await page.getByTestId("lesson-foto-capas").click();
    await page.getByTestId("school-start").click();
    await page.getByTestId("teacher-skip").click();
    await expect(page.getByTestId("teacher-say")).toContainText("Texto");
    await page.getByRole("button", { name: "Atrás" }).click();
    await expect(page.getByTestId("teacher-say")).toContainText("Formas");
    await page.getByRole("button", { name: "Minimizar maestro" }).click();
    await expect(page.getByTestId("teacher-pill")).toBeVisible();
    await page.getByTestId("teacher-pill").click();
    await expect(page.getByTestId("teacher")).toBeVisible();
    await page.getByRole("button", { name: "Salir de la lección" }).click();
    await expect(page.getByTestId("teacher")).toBeHidden();
  });
});

test.describe("escuela: cursos de medios", () => {
  const start = async (page: any, id: string) => {
    await page.getByTestId("school-open").click();
    await page.getByTestId(`lesson-${id}`).click();
    await page.getByTestId("school-start").click();
  };

  test("Vectorizar detecta las capas de trazado nuevas", async ({ page }) => {
    const errors = await boot(page);
    await start(page, "vectorizar-logo");
    await expect(page.getByTestId("teacher-say")).toContainText("Vectorizar capa");
    await page.waitForTimeout(500);
    await page.evaluate(async () => {
      const m: any = await import(/* @vite-ignore */ "/src/traceOps.ts");
      (window as any).__n = m.vectorizeActive({ colors: 4 });
    });
    await expect(page.getByTestId("teacher-say")).toContainText("Vector", { timeout: 5000 });
    await switchTo(page, "Vector");
    await expect(page.getByTestId("teacher-say")).toContainText("color");
    expect(errors).toEqual([]);
  });

  test("Motion detecta fotogramas clave", async ({ page }) => {
    await boot(page);
    await start(page, "motion-keyframes");
    await expect(page.getByTestId("teacher-say")).toContainText("cronómetro");
    const key = (t: number) =>
      page.evaluate(
        async ([DOC, t]) => {
          const D: any = await import(/* @vite-ignore */ DOC as string);
          const st = (window as any).__studio.useApp.getState();
          const id = st.doc.layers[0].id;
          st.commit("Fotograma", (d: any) => D.toggleKeyframe(d, null, id, "x", t));
        },
        [DOC, t] as const,
      );
    await key(0);
    await expect(page.getByTestId("teacher-say")).toContainText("otro momento");
    await key(2);
    await expect(page.getByTestId("teacher-say")).toContainText("suavizado");
  });

  test("Video detecta títulos añadidos", async ({ page }) => {
    await boot(page);
    await start(page, "video-titulos");
    await expect(page.getByTestId("teacher-say")).toContainText("Títulos");
    await page.getByRole("tab", { name: "Títulos", exact: true }).click();
    await page.getByText("Título grande").first().click();
    await expect(page.getByTestId("teacher-say")).toContainText("segundo título", { timeout: 5000 });
  });
});

test.describe("escuela: diseño y marca", () => {
  const start = async (page: any, id: string) => {
    await page.getByTestId("school-open").click();
    await page.getByTestId(`lesson-${id}`).click();
    await page.getByTestId("school-start").click();
  };

  test("UI detecta frame, texto y auto layout", async ({ page }) => {
    await boot(page);
    await start(page, "ui-pantalla");
    await expect(page.getByTestId("teacher-say")).toContainText("Frame");
    const f = await page.evaluate(() => {
      const { uiActions } = (window as any).__studio;
      uiActions.ensureUi();
      return uiActions.createNode("frame", null, { x: 0, y: 0, w: 300, h: 200 });
    });
    await expect(page.getByTestId("teacher-say")).toContainText("texto");
    await page.evaluate((f) => (window as any).__studio.uiActions.createNode("text", f, { w: 100, h: 30 }), f);
    await expect(page.getByTestId("teacher-say")).toContainText("rectángulo");
  });

  test("Marca detecta colores añadidos y Fundamentos detecta reglas", async ({ page }) => {
    await boot(page);
    await start(page, "marca-kit");
    await expect(page.getByTestId("teacher-say")).toContainText("nombre");
    await page.getByTestId("teacher-skip").click();
    await expect(page.getByTestId("teacher-say")).toContainText("color");
    await page.evaluate(async (DOC) => {
      const D: any = await import(/* @vite-ignore */ DOC);
      (window as any).__studio.useApp.getState().commit("Color", (d: any) => D.addBrandColor(d, "#ff8800", "Naranja"));
    }, DOC);
    await expect(page.getByTestId("teacher-say")).toContainText("tipografía");
    await page
      .getByTestId("teacher-exit")
      .or(page.getByRole("button", { name: "Salir de la lección" }))
      .click();
    await start(page, "teoria-composicion");
    await expect(page.getByTestId("teacher-say")).toContainText("reglas");
    await page.evaluate(() => (window as any).__studio.useApp.getState().setShowRulers(true));
    await expect(page.getByTestId("teacher-say")).toContainText("forma pequeña");
  });
});

test.describe("escuela: avanzado", () => {
  const start = async (page: any, id: string) => {
    await page.getByTestId("school-open").click();
    await page.getByTestId(`lesson-${id}`).click();
    await page.getByTestId("school-start").click();
  };

  test("Capa de ajuste y transformación libre", async ({ page }) => {
    const errors = await boot(page);
    await start(page, "foto-ajuste");
    await expect(page.getByTestId("teacher-say")).toContainText("capa de ajuste");
    await page.evaluate(async () => {
      const m: any = await import(/* @vite-ignore */ "/src/maskOps.ts");
      m.addAdjustLayer();
    });
    await expect(page.getByTestId("teacher-say")).toContainText("exposición", { timeout: 5000 });
    await page.getByTestId("school-open").click();
    await page.getByTestId("lesson-foto-transformar").click();
    await page.getByTestId("school-start").click();
    await expect(page.getByTestId("teacher-say")).toContainText("Ctrl/⌘ T");
    await page.keyboard.press("Control+t");
    await expect(page.getByTestId("teacher-say")).toContainText("esquina", { timeout: 5000 });
    expect(errors).toEqual([]);
  });

  test("Atajos detecta el diálogo y el video trae medios de práctica", async ({ page }) => {
    await boot(page);
    await start(page, "atajos-modos");
    await expect(page.getByTestId("teacher-say")).toContainText("lista de atajos");
    await page.evaluate(async () => {
      const m: any = await import(/* @vite-ignore */ "/src/shortcuts/dialogStore.ts");
      m.useShortcuts.getState().show();
    });
    await expect(page.getByTestId("teacher-say")).toContainText("Esc", { timeout: 5000 });
    await page.evaluate(async () => {
      const m: any = await import(/* @vite-ignore */ "/src/shortcuts/dialogStore.ts");
      m.useShortcuts.getState().hide();
    });
    await expect(page.getByTestId("teacher-say")).toContainText("Pluma");
    await page.getByRole("button", { name: "Salir de la lección" }).click();
    await start(page, "video-color");
    await expect(page.getByTestId("teacher-say")).toContainText("dos clips");
    expect(
      await page.evaluate(() => (window as any).__studio.useApp.getState().doc.timeline.tracks.flatMap((t: any) => t.clips).length),
    ).toBe(2);
  });
});

test.describe("escuela: cursos avanzados por modo", () => {
  const start = async (page: any, id: string) => {
    await page.getByTestId("school-open").click();
    await page.getByTestId(`lesson-${id}`).click();
    await page.getByTestId("school-start").click();
  };
  const say = (page: any) => page.getByTestId("teacher-say");

  test("Catálogo detecta estrellas, marca y palabra clave", async ({ page }) => {
    const errors = await boot(page);
    await start(page, "rev-catalogo");
    await expect(say(page)).toContainText("cinco estrellas");
    await page.locator('[data-rating="5"]').click();
    await expect(say(page)).toContainText("elegida", { timeout: 5000 });
    await page.locator('[data-flag="pick"]').click();
    await expect(say(page)).toContainText("palabra clave", { timeout: 5000 });
    await page.getByTestId("cat-tag-input").fill("mar");
    await page.getByTestId("cat-tag-input").press("Enter");
    await expect(page.getByTestId("teacher")).toContainText("Lección completa!", { timeout: 5000 });
    expect(errors).toEqual([]);
  });

  test("Páginas y deshacer en la lección de gestos", async ({ page }) => {
    await boot(page);
    await start(page, "doc-paginas");
    await expect(say(page)).toContainText("Documento");
    await page.getByRole("button", { name: "Listo, siguiente" }).click();
    await page.getByTestId("content-kind").click();
    await page.getByTestId("tab-documento").click();
    await page.getByTestId("page-add").click();
    await expect(say(page)).toContainText("Duplica", { timeout: 5000 });
    await page.getByTestId("page-copy").click();
    await expect(page.getByTestId("teacher")).toContainText("Lección completa!", { timeout: 5000 });
  });

  test("Símbolos detecta crear e insertar", async ({ page }) => {
    await boot(page);
    await start(page, "vec-simbolos");
    await expect(say(page)).toContainText("círculo");
    await page.evaluate(async () => {
      const app = (window as any).__studio.useApp.getState();
      const v: any = await import(/* @vite-ignore */ "/src/vectorStore.ts");
      v.useVector.setState({ sel: [app.doc.layers.find((l: any) => l.kind === "path").id] });
    });
    await page.getByRole("button", { name: "Listo, siguiente" }).click();
    await expect(say(page)).toContainText("Símbolos");
    await page.locator('[data-act="make-symbol"]').click();
    await expect(say(page)).toContainText("instancia", { timeout: 5000 });
    await page.locator('[data-act="place-symbol"]').click();
    await expect(page.getByTestId("teacher")).toContainText("Lección completa!", { timeout: 5000 });
  });
});

test.describe("escuela: RAW y texto en el lienzo", () => {
  const start = async (page: any, id: string) => {
    await page.getByTestId("school-open").click();
    await page.getByTestId(`lesson-${id}`).click();
    await page.getByTestId("school-start").click();
  };

  test("La lección de RAW abre el archivo de práctica y lo revela", async ({ page }) => {
    const errors = await boot(page);
    await start(page, "rev-raw");
    await page.getByTestId("raw-open").click();
    await expect(page.getByTestId("teacher-say")).toContainText("Exposición", { timeout: 20000 });
    expect(errors).toEqual([]);
  });

  test("Texto en el lienzo detecta el cuadro escrito", async ({ page }) => {
    const errors = await boot(page);
    await start(page, "foto-cuadro");
    await expect(page.getByTestId("teacher-say")).toContainText("Texto");
    await page.keyboard.press("t");
    await expect(page.getByTestId("teacher-say")).toContainText("cuadro", { timeout: 5000 });
    const box = (await page.locator("canvas").first().boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.35, box.y + box.height * 0.35);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.55, { steps: 8 });
    await page.mouse.up();
    await page.keyboard.type("Hola mundo");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("teacher-say")).toContainText("tamaño", { timeout: 5000 });
    expect(errors).toEqual([]);
  });
});

test.describe("escuela: rutas", () => {
  test("«¿Qué quieres lograr?» lleva a la primera lección y el simulador responde", async ({ page }) => {
    const errors = await boot(page);
    await page.getByTestId("school-open").click();
    await page.getByTestId("goal-fotos").click();
    await page.getByTestId("goal-start").click();
    await expect(page.getByTestId("school-intro")).toContainText("triángulo de exposición");
    const sim = page.getByTestId("exposure-sim");
    await expect(sim).toContainText("0 EV");
    await page.getByTestId("sim-iso").fill("6");
    await expect(sim).toContainText("Sobreexpuesta");
    // Escena y controles a la vez a la vista.
    const h = page.viewportSize()!.height;
    for (const el of [sim.locator("svg").first(), page.getByTestId("sim-aperture"), page.getByTestId("sim-iso")]) {
      const b = (await el.boundingBox())!;
      expect(b.y + b.height).toBeLessThanOrEqual(h);
    }
    expect(errors).toEqual([]);
  });

  test("Dibujo cuenta los trazos para avanzar", async ({ page }) => {
    const errors = await boot(page);
    await page.getByTestId("school-open").click();
    await page.getByTestId("lesson-dib-trazo").click();
    await page.getByTestId("school-start").click();
    await expect(page.getByTestId("teacher-say")).toContainText("puntos", { timeout: 5000 });
    const box = (await page.locator(".viewport .stage canvas").first().boundingBox())!;
    for (let i = 0; i < 5; i++) {
      await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * (0.25 + i * 0.1));
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * (0.25 + i * 0.1), { steps: 6 });
      await page.mouse.up();
    }
    await expect(page.getByTestId("teacher-say")).toContainText("onduladas", { timeout: 5000 });
    expect(errors).toEqual([]);
  });
});

test.describe("escuela: dibujo", () => {
  async function check(page: any) {
    if (await page.getByTestId("school-open").isVisible()) await page.getByTestId("school-open").click();
    else
      await page.evaluate(async () => {
        const m: any = await import(/* @vite-ignore */ "/src/school/schoolStore.ts");
        m.useSchool.getState().openCatalog();
      });
    await page.getByTestId("lesson-dib-luz").click();
    await expect(page.getByTestId("demo")).toContainText("Paso 1 de 5");
    await page.getByTestId("demo-next").click();
    await expect(page.getByTestId("demo")).toContainText("Paso 2 de 5");
    await page.getByTestId("demo-final").click();
    await expect(page.getByTestId("demo")).toContainText("Ejemplo terminado: compara");
    await page.getByTestId("demo-zones").click();
    await expect(page.getByTestId("demo-zones-art")).toContainText("5 sombra proyectada");
    await expect(page.getByTestId("mistakes")).toContainText("✓");
    // «← Cursos» visible y de su tamaño, debajo de la barra.
    const back = (await page.getByTestId("school-back").boundingBox())!;
    const bar = (await page.locator("header.topbar").boundingBox())!;
    expect(back.width).toBeLessThan(200);
    expect(back.y).toBeGreaterThanOrEqual(bar.y + bar.height);
    await page.getByTestId("school-start").click();
    await expect(page.getByTestId("teacher")).toBeVisible();
    await page.waitForTimeout(900);
    // La tarjeta no tapa el documento de práctica.
    const overlap = await page.evaluate(() => {
      const app = (window as any).__studio.useApp.getState();
      const v = document.querySelector(".viewport")!.getBoundingClientRect();
      const view = app.wsUi[app.workspace].view;
      const c = document.querySelector('[data-testid="teacher"]')!.getBoundingClientRect();
      const d = {
        l: v.left + view.panX,
        t: v.top + view.panY,
        r: v.left + view.panX + app.doc.width * view.zoom,
        b: v.top + view.panY + app.doc.height * view.zoom,
      };
      return Math.max(0, Math.min(d.r, c.right) - Math.max(d.l, c.left)) * Math.max(0, Math.min(d.b, c.bottom) - Math.max(d.t, c.top));
    });
    expect(overlap).toBe(0);
    await expect(page.locator(".context-bar:visible, .modbar:visible")).toHaveCount(0);
    // Legible sobre cualquier lienzo: fondo opaco y contraste suficiente, en claro y oscuro.
    for (const theme of ["light", "dark"]) {
      const res = await page.evaluate((t: string) => {
        document.documentElement.dataset.theme = t;
        const rgb = (s: string) => {
          const c = document.createElement("canvas").getContext("2d")!;
          c.fillStyle = s;
          c.fillRect(0, 0, 1, 1);
          return Array.from(c.getImageData(0, 0, 1, 1).data);
        };
        const card = document.querySelector<HTMLElement>('[data-testid="teacher"]')!;
        const bg = rgb(getComputedStyle(card).backgroundColor);
        const fg = rgb(getComputedStyle(card.querySelector('[data-testid="teacher-say"]')!).color);
        const lum = ([r, g, b]: number[]) =>
          [r, g, b]
            .map((v) => v / 255)
            .map((v) => (v <= 0.04 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
            .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
        const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
        return { alpha: bg[3], ratio: (a + 0.05) / (b + 0.05) };
      }, theme);
      expect(res.alpha).toBe(255);
      expect(res.ratio).toBeGreaterThan(7);
    }
  }

  test("demostración, «Cursos», tarjeta legible y sin tapar (escritorio)", async ({ page }) => {
    const errors = await boot(page);
    await check(page);
    expect(errors).toEqual([]);
  });

  test.describe("tablet", () => {
    test.use({ viewport: { width: 1280, height: 800 }, hasTouch: true });
    test("demostración, «Cursos», tarjeta legible y sin tapar", async ({ page }) => {
      await page.goto("/?tablet=1");
      await page.waitForFunction(() => !!(window as any).__studio);
      await check(page);
    });
  });
});
