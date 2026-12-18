# Firma, notarización y actualizaciones automáticas

Todo el pipeline está implementado en `.github/workflows/release.yml` y `scripts/release-config.mjs`. **Cada bloque se activa solo si existe su secreto**; sin secretos el workflow publica instaladores sin firmar (borrador de release). No hay ninguna credencial en el repositorio.

Para publicar: sube una etiqueta `vX.Y.Z` igual a `version` de `tauri.conf.json` (el workflow lo verifica) → crea un **borrador** de release con los instaladores. Tú lo revisas y lo publicas.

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

## 3. Actualizaciones automáticas

Independiente de las firmas de Apple/Microsoft: usa su propia llave.

1. Genera el par de llaves (una sola vez, en tu equipo): `pnpm --filter @estudio/desktop tauri signer generate -w ~/.tauri/estudio.key`. Guarda la privada en un lugar seguro (si la pierdes, ya no podrás actualizar las apps instaladas).
2. Secretos: `TAURI_UPDATER_PUBKEY` (contenido de `estudio.key.pub`), `TAURI_SIGNING_PRIVATE_KEY` (contenido de `estudio.key`), `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` (si la protegiste).
3. El release publica `latest.json` y los paquetes `.sig`; la app consulta `https://github.com/<repo>/releases/latest/download/latest.json`. **El repositorio debe ser público** (o cambiar el endpoint a un hosting propio), porque la app no lleva credenciales.

Cómo funciona en la app (`src-tauri/src/updater.rs`): 8 s después de abrir busca en silencio; si hay versión nueva pregunta "Actualizar / Más tarde" y reinicia. Menú **Ayuda → Buscar actualizaciones…** lo hace a mano. Las compilaciones sin la característica Cargo `updater` (CI normal, desarrollo) solo muestran un aviso. Las actualizaciones verifican la firma con la llave pública incrustada.

## Resumen: qué necesito de ti

| Para…                   | Cuenta                            | Secretos    |
| ----------------------- | --------------------------------- | ----------- |
| Mac sin advertencias    | Apple Developer Program           | 6 `APPLE_*` |
| Windows sin SmartScreen | Azure Trusted Signing (u otra CA) | 6 `AZURE_*` |
| Actualizaciones         | Ninguna (llave propia)            | 3 `TAURI_*` |
