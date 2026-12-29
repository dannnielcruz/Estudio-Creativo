/** Carga las caras de la Inter de la app. Son archivos locales; el plazo evita que un fallo la deje sin abrir. */
export async function loadInter(timeout = 3000): Promise<void> {
  const faces = [...document.fonts].filter((f) => f.family.replace(/["']/g, "") === "Inter Variable");
  await Promise.race([Promise.allSettled(faces.map((f) => f.load())), new Promise((done) => setTimeout(done, timeout))]);
}
