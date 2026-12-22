import { expect, test } from "@playwright/test";
import { boot, createFromHome } from "./helpers";
import { installTauriMock } from "./tauri-mock";

const calls = (p: import("@playwright/test").Page, cmd: string) =>
  p.evaluate((c) => (window as any).__fs.calls.filter((x: string) => x === c).length, cmd);

test("recibir lápiz por la red: el diálogo se queda abierto con dirección y código", async ({ page }) => {
  await installTauriMock(page, []);
  await boot(page);
  await createFromHome(page, "Foto");
  await page.getByTestId("window-menu").click();
  await page.getByTestId("pen-net-receive").click();
  await expect(page.getByTestId("pen-net-code")).toHaveText("482913");
  await expect(page.getByTestId("pen-net-addr")).toHaveText("192.168.1.20:50123");
  await expect(page.getByTestId("pen-net-state")).toContainText("Esperando");

  // «Listo» cierra; al volver a abrir se ve la misma conexión, sin reiniciarla.
  await page.getByRole("button", { name: "Listo" }).click();
  await page.getByTestId("window-menu").click();
  await page.getByTestId("pen-net-receive").click();
  await expect(page.getByTestId("pen-net-code")).toHaveText("482913");
  expect(await calls(page, "pen_net_listen")).toBe(1);
  await page.getByTestId("pen-net-stop").click();
  await expect(page.getByTestId("pen-net-dialog")).toHaveCount(0);
  await expect.poll(() => calls(page, "pen_net_stop")).toBe(1);
});

test("conectar como tableta gráfica: un código erróneo se ve en el diálogo", async ({ page }) => {
  await installTauriMock(page, []);
  await boot(page);
  await createFromHome(page, "Foto");
  await page.getByTestId("window-menu").click();
  await page.getByTestId("pen-net-connect").click();
  await page.getByTestId("pen-net-input-addr").fill("192.168.1.20:50123");
  await page.getByTestId("pen-net-input-code").fill("000000");
  await page.getByTestId("pen-net-go").click();
  await expect(page.getByTestId("pen-net-dialog").getByRole("alert")).toContainText("no coincide");
  await page.getByTestId("pen-net-input-code").fill("482913");
  await page.getByTestId("pen-net-go").click();
  await expect(page.getByTestId("pen-net-dialog")).toHaveCount(0);
  await expect(page.getByTestId("pad-surface")).toBeVisible();
});

test("tableta gráfica: la palma no dibuja y el lápiz manda sobre el dedo", async ({ page }) => {
  await boot(page);
  await createFromHome(page, "Foto");
  await page.getByTestId("window-menu").click();
  await page.getByTestId("pen-pad").click();
  const sent = await page.evaluate(async () => {
    const got: string[] = [];
    new BroadcastChannel("estudio-pen").onmessage = (e) => {
      if (e.data.t === "pen") got.push(`${e.data.ev.type}:${e.data.ev.k}`);
    };
    Element.prototype.setPointerCapture = () => {};
    const pad = document.querySelector('[data-testid="pad-surface"]')!;
    const fire = (type: string, pointerType: string, pointerId: number, size = 10) =>
      pad.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          pointerType,
          pointerId,
          width: size,
          height: size,
          clientX: 200,
          clientY: 200,
          pressure: 0.5,
        }),
      );
    fire("pointerdown", "touch", 1, 90); // palma ancha: nada
    fire("pointerup", "touch", 1, 90);
    fire("pointerdown", "touch", 2); // dedo: empieza un trazo
    fire("pointerdown", "pen", 3); // llega el lápiz: anula el dedo
    fire("pointermove", "touch", 2);
    fire("pointermove", "pen", 3);
    fire("pointerup", "touch", 2);
    fire("pointerup", "pen", 3);
    await new Promise((r) => setTimeout(r, 900));
    fire("pointerdown", "touch", 4); // visto un lápiz, el dedo ya no dibuja
    fire("pointerup", "touch", 4);
    await new Promise((r) => setTimeout(r, 200));
    return got;
  });
  expect(sent).toEqual(["touch:down", "touch:cancel", "pen:down", "pen:move", "pen:up"]);
});
