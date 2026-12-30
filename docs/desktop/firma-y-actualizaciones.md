# Firma, notarización y actualizaciones automáticas

Todo el pipeline está implementado en `.github/workflows/release.yml` y `scripts/release-config.mjs`. **Cada bloque se activa solo si existe su secreto**; sin secretos el workflow publica instaladores sin firmar. No hay ninguna credencial en el repositorio.

Para publicar: sube una etiqueta `vX.Y.Z` igual a `version` de `tauri.conf.json` (el workflow lo verifica) → el workflow compila Mac (solo chip Apple; ya no se publica para Intel) y Windows y **publica el release directamente** con los instaladores y `latest.json` (no queda borrador: el actualizador solo ve releases públicos).

## 1. Mac: firma + notarización

**Qué creas tú**

1. Cuenta del **Apple Developer Program** (≈ US$99/año, https://developer.apple.com/programs/). Aprobación puede tardar de horas a días.
2. En developer.apple.com → Certificates: un certificado **Developer ID Application**. Expórtalo desde Acceso a Llaveros como `.p12` con una contraseña.
3. En appleid.apple.com → Seguridad: una **contraseña específica de app**.
4. Tu **Team ID** (developer.apple.com → Membership).

**Secretos del repositorio** (Settings → Secrets and variables → Actions)

| Secreto                      | Valor                                                                                           |
| ---------------------------- | ----------------------------------------------------------------------------------------------- |
| `APPLE_CERTIFICATE`          | El `.p12` en base64: `base64 -i cert.p12 \| pbcopy`                                             |
| `APPLE_CERTIFICATE_PASSWORD` | Contraseña del `.p12`                                                                           |
| `APPLE_SIGNING_IDENTITY`     | Ej. `Developer ID Application: Tu Nombre (TEAMID)` (`security find-identity -v -p codesigning`) |
| `APPLE_ID`                   | Tu correo de Apple ID                                                                           |
| `APPLE_PASSWORD`             | La contraseña específica de app                                                                 |
| `APPLE_TEAM_ID`              | Tu Team ID                                                                                      |

Con esto `tauri-action` firma con Hardened Runtime, envía a notarizar y engrapa el ticket al `.dmg`. _(No probado aún: requiere tus cuentas.)_

## 2. Windows: firma

Opción implementada: **Azure Trusted Signing** (hoy llamado Artifact Signing; suscripción de pago mensual baja, ≈ US$10/mes, y verificación de identidad; **comprueba que esté disponible para tu país y tipo de cuenta** en https://learn.microsoft.com/azure/trusted-signing/). Reputación SmartScreen inmediata mucho más rápida que un certificado OV.

**Qué creas tú**: suscripción de Azure → recurso _Trusted Signing account_ → validación de identidad → _Certificate profile_ → registro de app en Microsoft Entra con rol _Trusted Signing Certificate Profile Signer_ y un secreto de cliente.

| Secreto                                                     | Valor                                                                  |
| ----------------------------------------------------------- | ---------------------------------------------------------------------- |
| `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET` | De la app registrada en Entra                                          |
| `AZURE_SIGNING_ENDPOINT`                                    | Ej. `https://eus.codesigning.azure.net` (según la región de tu cuenta) |
| `AZURE_SIGNING_ACCOUNT`                                     | Nombre de la cuenta de firma                                           |
| `AZURE_SIGNING_PROFILE`                                     | Nombre del perfil de certificado                                       |

El script genera `bundle.windows.signCommand` con `trusted-signing-cli`. Alternativa si Azure no te aplica: certificado de firma de código (OV/EV, ≈ US$200–500/año; las CA entregan la clave en token/HSM en la nube, así que hay que cambiar `signCommand` a la herramienta de esa CA). _(No probado aún: requiere tus cuentas.)_

## 3. Actualizaciones automáticas (con el código en un repo privado)

La app instalada no lleva credenciales, así que el endpoint debe ser público. Para no exponer el código, los instaladores y `latest.json` se publican en un **repositorio público aparte, solo de releases** (sin código).

1. Crea en GitHub un repo **público y vacío** (ej. `dannnielcruz/estudio-creativo-releases`, con un README).
2. Crea un **fine-grained personal access token** (Settings → Developer settings) limitado **solo a ese repo**, permiso _Contents: Read and write_. Guárdalo como secreto `RELEASES_REPO_TOKEN` en el repo del código.
3. En el repo del código: Settings → Secrets and variables → Actions → _Variables_ → `RELEASES_REPO` = `dannnielcruz/estudio-creativo-releases` (es público, por eso es variable y no secreto).
4. Llaves del actualizador (una sola vez, en tu equipo): `pnpm --filter @estudio/desktop tauri signer generate -w ~/.tauri/estudio.key`. Guarda la privada en un lugar seguro (si la pierdes, no podrás actualizar las apps instaladas). Secretos: `TAURI_UPDATER_PUBKEY` (contenido de `estudio.key.pub`), `TAURI_SIGNING_PRIVATE_KEY` (contenido de `estudio.key`) y `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` si la protegiste.

El workflow publica el release en el repo público; la app consulta `https://github.com/<RELEASES_REPO>/releases/latest/download/latest.json`. Sin `RELEASES_REPO` (o sin las llaves) el actualizador se omite y el release se publica en el repo privado. Alternativa sin GitHub: servir `latest.json` y los paquetes desde un CDN/bucket y cambiar el `endpoints` en `scripts/release-config.mjs`.

Cómo funciona en la app (`src-tauri/src/updater.rs`): 8 s después de abrir busca en silencio; si hay versión nueva pregunta "Actualizar / Más tarde" y reinicia. Menú **Ayuda → Buscar actualizaciones…** lo hace a mano. Las compilaciones sin la característica Cargo `updater` (CI normal, desarrollo) solo muestran un aviso. Funciona igual en Mac y Windows (es el mismo código de Rust). Las actualizaciones verifican la firma con la llave pública incrustada. Antes de instalar se guardan todos los proyectos abiertos, se ofrece esperar a exportaciones u otros trabajos en curso, y al volver se reabren ([ADR 0066](../adr/0066-guardar-antes-de-actualizar.md)).

## Resumen: qué necesito de ti

| Para…                   | Cuenta                            | Secretos    |
| ----------------------- | --------------------------------- | ----------- |
| Mac sin advertencias    | Apple Developer Program           | 6 `APPLE_*` |
| Windows sin SmartScreen | Azure Trusted Signing (u otra CA) | 6 `AZURE_*` |
| Actualizaciones         | Ninguna (llave propia)            | 3 `TAURI_*` |

## Versiones y etiquetas

La etiqueta debe ser `v` + `version` de `tauri.conf.json`. Los instaladores de Windows son solo NSIS (`.exe`): el `.msi` de WiX exige prerelease numérico y no admite versiones como `0.1.0-beta`.

## Publicar una versión nueva (flujo)

1. En un PR, sube `version` en `apps/desktop/src-tauri/tauri.conf.json` (por ejemplo `0.1.1`; en pruebas `0.1.1-beta`). Debe ser **mayor** que la instalada: el actualizador solo ofrece versiones superiores.
2. Fusiona el PR a `main` con CI verde.
3. Lanza **Actions → Publicar versión** con el tag `v` + esa versión (o sube la etiqueta `vX.Y.Z`). El workflow comprueba que coincidan.
4. Al terminar (≈ 20 min, unos US$1 de minutos de Actions) el release ya es público y `latest.json` apunta a los instaladores nuevos. Las apps instaladas lo detectan al abrir (a los 8 s) o con **Ayuda → Buscar actualizaciones…**, preguntan «Actualizar / Más tarde» y se reinician solas.

Nota: Mac y Windows se suben en paralelo; durante unos minutos `latest.json` puede no incluir todavía alguna plataforma, y esa plataforma simplemente no ve la actualización hasta la siguiente comprobación.

Si falla la subida de Mac o de Windows, el APK se compila igual mientras el release ya exista. La tablet Android se actualiza con el mismo release (APK firmado + `android-latest.json`); ver [docs/android.md](../android.md).
