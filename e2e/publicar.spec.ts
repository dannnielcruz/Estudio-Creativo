import { expect, test, type Page } from "@playwright/test";
import { addRectLayer, boot, createFromHome } from "./helpers";
import { installTauriMock } from "./tauri-mock";

// Publicar en redes: guía de conexión, confirmación previa y reintentos. Las redes se simulan; nada sale a internet.
const sends = (page: Page) => page.evaluate(() => (window as any).__publish.sends);

async function scheduled(page: Page) {
  await installTauriMock(page, []);
  const errors = await boot(page);
  await createFromHome(page, "Contenido");
  await addRectLayer(page);
  await page.getByTestId("view-calendario").click();
  await page.getByTestId("cal-draft").first().click();
  await page.getByTestId("cal-network").selectOption("facebook");
  await page.getByTestId("cal-caption").fill("Semana del mar");
  await page.getByTestId("cal-caption").blur();
  return errors;
}

async function connectFacebook(page: Page) {
  await page.getByTestId("cal-accounts").click();
  await page.getByTestId("pub-fb-token").fill("EAAtoken-de-prueba-largo-123456");
  await page.getByTestId("pub-fb-pages").click();
  await page.getByTestId("pub-fb-page").click();
  await expect(page.getByTestId("pub-account")).toContainText("Marea Estudio");
}

test("guía, conexión, prueba y confirmación antes de publicar en Facebook", async ({ page }) => {
  const errors = await scheduled(page);
  await page.getByTestId("cal-accounts").click();
  await expect(page.getByTestId("pub-guide")).toContainText("política de privacidad");
  await expect(page.getByTestId("pub-copy-text")).toHaveText("Copiar texto base");
  await page.getByTestId("pub-open").first().click();
  await expect.poll(() => page.evaluate(() => (window as any).__publish.opened)).toEqual(["https://developers.facebook.com/"]);
  await page.getByTestId("pub-net-x").click();
  await expect(page.getByTestId("pub-disabled")).toContainText("cobra");
  await page.getByRole("button", { name: "Cerrar", exact: true }).click();
  await connectFacebook(page);
  await page.getByTestId("pub-test").click();
  await expect(page.getByTestId("pub-test-result")).toContainText("funciona");
  await page.getByRole("button", { name: "Cerrar", exact: true }).click();

  await page.getByTestId("cal-publish").click();
  await expect(page.getByTestId("pub-summary")).toContainText("Marea Estudio");
  await expect(page.getByTestId("pub-summary")).toContainText("Cualquier persona");
  await expect(page.getByTestId("pub-media").locator("img")).toHaveCount(1);
  await expect(page.getByTestId("pub-message")).toHaveValue("Semana del mar");
  expect(await sends(page)).toHaveLength(0);
  await page.getByTestId("pub-send").click();
  await expect(page.getByTestId("pub-done")).toContainText("Publicada en Facebook");
  const [sent] = await sends(page);
  expect(sent).toMatchObject({ network: "facebook", notThere: false, content: { message: "Semana del mar" } });
  expect(sent.content.images).toHaveLength(1);
  await page.getByRole("button", { name: "Listo" }).click();
  await expect(page.getByTestId("cal-status")).toHaveValue("publicada");
  await expect(page.getByTestId("cal-publish")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("si no se sabe si salió, se pregunta y no se reenvía solo", async ({ page }) => {
  await scheduled(page);
  await connectFacebook(page);
  await page.getByRole("button", { name: "Cerrar", exact: true }).click();
  await page.evaluate(() =>
    (window as any).__publish.outcomes.push({ kind: "unknown", message: "No se sabe si el intento anterior llegó a publicarse." }),
  );
  await page.getByTestId("cal-publish").click();
  await page.getByTestId("pub-send").click();
  await expect(page.getByTestId("pub-unknown")).toBeVisible();
  await expect(page.getByTestId("pub-recheck")).toHaveClass(/primary/);
  await expect(page.getByTestId("pub-not-there")).not.toHaveClass(/primary/);
  await page.getByTestId("pub-leave").click();
  await expect(page.getByTestId("pub-confirm")).toHaveCount(0);
  await expect(page.getByTestId("cal-status")).not.toHaveValue("publicada");
  await page.evaluate(() => (window as any).__publish.outcomes.push({ kind: "unknown", message: "Sigue sin saberse." }));
  await page.getByTestId("cal-publish").click();
  await page.getByTestId("pub-send").click();
  await expect(page.getByTestId("pub-unknown")).toContainText("Sigue sin saberse.");
  expect(await sends(page)).toHaveLength(2);
  await page.getByTestId("pub-not-there").click();
  await expect(page.getByTestId("pub-done")).toBeVisible();
  expect((await sends(page))[2].notThere).toBe(true);
});

test("YouTube pide video, título y público infantil, y empieza en privado", async ({ page }) => {
  await scheduled(page);
  await page.getByTestId("cal-accounts").click();
  await page.getByTestId("pub-net-youtube").click();
  await page.getByTestId("pub-yt-id").fill("cliente-de-prueba.apps.googleusercontent.com");
  await page.getByTestId("pub-yt-secret").fill("secreto-de-prueba");
  await page.getByTestId("pub-yt-connect").click();
  await expect(page.getByTestId("pub-account")).toContainText("Canal de Marea");
  await page.getByRole("button", { name: "Cerrar", exact: true }).click();
  await page.getByTestId("cal-publish").click();
  await expect(page.getByTestId("pub-privacy")).toHaveValue("private");
  await expect(page.getByTestId("pub-send")).toBeDisabled();
  await page.getByTestId("pub-video").setInputFiles({ name: "clip.mp4", mimeType: "video/mp4", buffer: Buffer.from("video de prueba") });
  await expect(page.getByTestId("pub-send")).toBeDisabled();
  await expect(page.getByRole("radiogroup").getByRole("radio", { checked: true })).toHaveCount(0);
  await page.getByTestId("pub-kids-no").click();
  await page.getByTestId("pub-send").click();
  await expect(page.getByTestId("pub-done")).toBeVisible();
  expect((await sends(page))[0].content).toMatchObject({ privacy: "private", made_for_kids: false, video: "s1" });
});

test("Instagram deja las imágenes para el paquete manual y LinkedIn se conecta con un token", async ({ page }) => {
  await scheduled(page);
  await page.getByTestId("cal-accounts").click();
  await page.getByTestId("pub-net-instagram").click();
  await page.getByTestId("pub-fb-token").fill("EAAtoken-de-prueba-largo-123456");
  await page.getByTestId("pub-fb-pages").click();
  await page.getByTestId("pub-fb-page").click();
  await expect(page.getByTestId("pub-account")).toContainText("@marea");
  await page.getByRole("button", { name: "Cerrar", exact: true }).click();
  await page.getByTestId("cal-publish").click();
  await expect(page.getByTestId("pub-manual")).toBeVisible();
  await expect(page.getByTestId("pub-send")).toBeDisabled();
  await page.getByRole("button", { name: "Cancelar" }).click();
  await page.getByTestId("cal-accounts").click();
  await page.getByTestId("pub-net-linkedin").click();
  await page.getByTestId("pub-fb-token").fill("AQtoken-de-prueba-largo-123456");
  await page.getByTestId("pub-li-connect").click();
  await expect(page.getByTestId("pub-account")).toContainText("Dani");
});

test.describe("en la tablet", () => {
  test.use({
    userAgent: "Mozilla/5.0 (Linux; Android 15; SM-X910) AppleWebKit/537.36 Chrome/130 Safari/537.36",
    hasTouch: true,
    viewport: { width: 1480, height: 924 },
  });
  test("conecta, confirma y publica imágenes y video igual que en el escritorio", async ({ page }) => {
    const errors = await scheduled(page);
    await connectFacebook(page);
    await expect(page.getByTestId("pub-accounts")).not.toContainText("llavero");
    await page.getByRole("button", { name: "Cerrar", exact: true }).click();
    await page.getByTestId("cal-publish").click();
    await expect(page.getByTestId("pub-summary")).toContainText("Marea Estudio");
    expect(await sends(page)).toHaveLength(0);
    await page.getByTestId("pub-send").click();
    await expect(page.getByTestId("pub-done")).toContainText("Publicada en Facebook");
    expect((await sends(page))[0].content.images).toHaveLength(1);
    expect(errors).toEqual([]);
  });

  test("sube un video a YouTube por trozos", async ({ page }) => {
    await scheduled(page);
    await page.getByTestId("cal-accounts").click();
    await page.getByTestId("pub-net-youtube").click();
    await page.getByTestId("pub-yt-id").fill("cliente-de-prueba.apps.googleusercontent.com");
    await page.getByTestId("pub-yt-secret").fill("secreto-de-prueba");
    await page.getByTestId("pub-yt-connect").click();
    await expect(page.getByTestId("pub-account")).toContainText("Canal de Marea");
    await page.getByRole("button", { name: "Cerrar", exact: true }).click();
    await page.getByTestId("cal-publish").click();
    await page.getByTestId("pub-video").setInputFiles({ name: "clip.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(1_300_000, 7) });
    await page.getByTestId("pub-kids-no").click();
    await page.getByTestId("pub-send").click();
    await expect(page.getByTestId("pub-done")).toBeVisible();
    expect((await sends(page))[0].content.video).toBe("s1");
  });
});
