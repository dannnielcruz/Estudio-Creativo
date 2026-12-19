# Lista de verificación: instalar 0.1.1 y actualizar solo a 0.1.2

Hecha para que la persona que publica la versión la recorra en **equipo real** (unos 20 minutos por sistema). Qué ya cubre la CI y qué solo se puede ver a mano está al final.

## Antes

- [ ] La versión nueva está **publicada** (no borrador) en el repositorio de releases y trae `latest.json` con firmas de Mac y Windows (ver [firma-y-actualizaciones.md](firma-y-actualizaciones.md)).
- [ ] Tienes a mano el instalador de la **0.1.1** (Mac: `.dmg`; Windows: `.exe` NSIS) y un proyecto `.estudio` real con varias capas, texto y, si puedes, un medio de Video.

## En Mac y en Windows (repetir en cada uno)

1. [ ] Instala la **0.1.1** en limpio (si ya hay otra, desinstala y borra la carpeta de datos). Sin firma: sigue [instalar-sin-firma.md](instalar-sin-firma.md).
2. [ ] Abre la app; **Ayuda → Acerca de** dice 0.1.1.
3. [ ] Abre tu proyecto real (doble clic y también Archivo → Abrir). Cambia de espacio (Foto → Vector → Video) sin que se pierda nada.
4. [ ] Escribe texto en el lienzo y abre el selector de tipografía: deben salir **muchas más** que las 5 básicas (en esta versión salen las instaladas en el equipo).
5. [ ] Guarda (⌘/Ctrl+S) y cierra.
6. [ ] Vuelve a abrir la app y espera ~8 s: aparece «Actualizar / Más tarde». Si no sale, **Ayuda → Buscar actualizaciones…**.
7. [ ] Pulsa **Actualizar**: descarga, reinicia sola y **Acerca de** dice 0.1.2.
8. [ ] El proyecto del paso 5 abre igual en la 0.1.2 (capas, texto, medios).
9. [ ] Anota cualquier aviso del sistema (Gatekeeper, SmartScreen, antivirus) con captura.

## Qué se probó dónde

| Comprobación                                                     | CI (Actions)                            | Equipo real                |
| ---------------------------------------------------------------- | --------------------------------------- | -------------------------- |
| Compila e instala en limpio en macOS y Windows, arranca          | sí (workflow instaladores)              | —                          |
| Doble clic en `.estudio` e instancia única                       | sí                                      | confirmar                  |
| Abrir/guardar/reabrir proyecto y migración desde formatos viejos | sí (E2E con backend simulado)           | confirmar                  |
| Firma del instalador y de la actualización                       | solo se verifica la llave               | **solo real**              |
| Que 0.1.1 detecte, descargue y se reinicie en 0.1.2              | no                                      | **solo real**              |
| Lista de tipografías del sistema (Rust)                          | prueba de Rust en CI y E2E con simulado | **solo real** (ver paso 4) |
| Avisos de Gatekeeper / SmartScreen                               | no                                      | **solo real**              |
