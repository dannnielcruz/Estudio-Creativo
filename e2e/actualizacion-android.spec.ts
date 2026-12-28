import { expect, test, type Page } from "@playwright/test";

// La tarjeta de actualización de la tablet con Android simulado: nunca debe quedarse en «Instalando…» sin salida.
test.use({ userAgent: "Mozilla/5.0 (Linux; Android 16; SM-X910) AppleWebKit/537.36 Chrome/140 Safari/537.36" });

async function open(page: Page) {
  await page.addInitScript(() => {
    const w = window as any;
    w.__calls = [];
    w.__status = "pending";
    let n = 0;
    w.__TAURI_INTERNALS__ = {
      transformCallback: () => ++n,
      unregisterCallback: () => {},
      metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main" } },
      invoke: async (cmd: string) => {
        w.__calls.push(cmd);
        if (cmd === "app_update_check") return { version: "9.9.9", notes: "" };
        if (cmd === "app_update_install") return "started";
        if (cmd === "app_update_status") return w.__status;
        if (cmd === "app_update_confirm") return "opened";
        return null;
      },
    };
  });
  await page.clock.install();
  await page.goto("/");
  await page.clock.fastForward(9000);
  const card = page.locator(".update-card");
  await card.getByRole("button", { name: "Instalar" }).click();
  await expect(card).toContainText("Instalando…");
  return card;
}

const calls = (page: Page) => page.evaluate(() => (window as any).__calls as string[]);

test("si Android no contesta, avisa que no avanza y da salida", async ({ page }) => {
  const card = await open(page);
  await page.clock.fastForward(46_000);
  await expect(card).toContainText("La instalación no avanza");
  await card.getByRole("button", { name: "Descargar a mano" }).click();
  await expect.poll(() => calls(page)).toContain("app_update_browser");
  await card.getByRole("button", { name: "Reintentar" }).click();
  await expect(card).toContainText("Instalando…");
});

test("si falta confirmar, deja volver a abrir la ventana; si la rechaza, dice por qué", async ({ page }) => {
  const card = await open(page);
  await page.evaluate(() => ((window as any).__status = "confirm"));
  await page.clock.runFor(1500);
  await card.getByRole("button", { name: "Abrir confirmación" }).click();
  await expect.poll(() => calls(page)).toContain("app_update_confirm");
  await page.evaluate(() => ((window as any).__status = "failed:2:INSTALL_FAILED_VERIFICATION_FAILURE"));
  await page.clock.runFor(1500);
  await expect(card).toContainText("La tablet bloqueó la instalación");
  await expect(card).toContainText("INSTALL_FAILED_VERIFICATION_FAILURE");
  await expect(card.getByRole("button", { name: "Reintentar" })).toBeVisible();
});
