// Genera, a partir de apps/desktop/file-types.json, lo que cada sistema necesita para ofrecer
// «Abrir con Estudio Creativo». Uso: `node scripts/file-types.mjs` (con `--check` solo comprueba).
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
const { groups, macImportedTypes } = JSON.parse(readFileSync(root + "apps/desktop/file-types.json", "utf8"));
const own = groups.find((g) => g.id === "estudio");
const others = groups.filter((g) => g !== own);
const json = (v) => JSON.stringify(v, null, 2) + "\n";
const xml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** macOS: «Alternate» ofrece la app en «Abrir con» sin quitarle a nadie el lugar de predeterminada. */
export function macConfig() {
  const association = (g) => ({
    ext: g.ext,
    contentTypes: g.uti,
    name: g.name,
    description: g.name,
    role: "Editor",
    rank: g === own ? "Owner" : "Alternate",
    // El tipo propio lo declara la app (exportado); los demás ya existen o se importan en Info.plist.
    ...(g === own ? { exportedType: { identifier: g.uti[0], conformsTo: ["public.data"] } } : {}),
  });
  return json({ bundle: { fileAssociations: groups.map(association) } });
}

export function infoPlist() {
  const raw = groups.find((g) => g.id === "raw").ext;
  const types = macImportedTypes
    .map(
      (t) => `    <dict>
      <key>UTTypeIdentifier</key><string>${t.uti}</string>
      <key>UTTypeConformsTo</key><array><string>${t.conformsTo}</string></array>
      <key>UTTypeTagSpecification</key>
      <dict>
        <key>public.filename-extension</key>
        <array>${(t.ext === "@raw" ? raw : t.ext).map((e) => `<string>${e}</string>`).join("")}</array>
      </dict>
    </dict>`,
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<!-- Generado por scripts/file-types.mjs. Tauri lo mezcla con su Info.plist. -->
<plist version="1.0">
<dict>
  <key>NSMicrophoneUsageDescription</key>
  <string>Estudio Creativo usa el micrófono solo cuando pulsas «Grabar voz» o «Grabar pantalla».</string>
  <key>UTImportedTypeDeclarations</key>
  <array>
${types}
  </array>
</dict>
</plist>
`;
}

/**
 * Windows: la asociación de Tauri escribe el programa predeterminado de la extensión, así que solo se usa
 * para .estudio. El resto se registra en «Abrir con» y en «Aplicaciones predeterminadas» sin apropiarse.
 */
export function nsisHooks() {
  const exe = "${MAINBINARYNAME}.exe";
  const cmd = `'"$INSTDIR\\${exe}" "%1"'`;
  const app = `"Software\\Classes\\Applications\\${exe}"`;
  const caps = `"Software\\Estudio Creativo\\Capabilities"`;
  const progid = (g) => `EstudioCreativo.${g.id}`;
  const add = [],
    del = [];
  for (const g of others) {
    const key = `Software\\Classes\\${progid(g)}`;
    add.push(
      `  WriteRegStr SHCTX "${key}" "" "${g.name}"`,
      `  WriteRegStr SHCTX "${key}\\DefaultIcon" "" '"$INSTDIR\\${exe}",0'`,
      `  WriteRegStr SHCTX "${key}\\shell\\open\\command" "" ${cmd}`,
    );
    for (const e of g.ext) {
      add.push(
        `  WriteRegStr SHCTX "Software\\Classes\\.${e}\\OpenWithProgids" "${progid(g)}" ""`,
        `  WriteRegStr SHCTX "Software\\Classes\\Applications\\${exe}\\SupportedTypes" ".${e}" ""`,
        `  WriteRegStr SHCTX "Software\\Estudio Creativo\\Capabilities\\FileAssociations" ".${e}" "${progid(g)}"`,
      );
      del.push(`  DeleteRegValue SHCTX "Software\\Classes\\.${e}\\OpenWithProgids" "${progid(g)}"`);
    }
    del.push(`  DeleteRegKey SHCTX "${key}"`);
  }
  const notify = "  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'";
  return `; Generado por scripts/file-types.mjs. No editar a mano.
!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr SHCTX ${app} "FriendlyAppName" "Estudio Creativo"
  WriteRegStr SHCTX "Software\\Classes\\Applications\\${exe}\\shell\\open\\command" "" ${cmd}
  WriteRegStr SHCTX ${caps} "ApplicationName" "Estudio Creativo"
  WriteRegStr SHCTX ${caps} "ApplicationDescription" "Foto, vector, video y diseño"
  WriteRegStr SHCTX "Software\\RegisteredApplications" "Estudio Creativo" ${caps}
${add.join("\n")}
${notify}
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
${del.join("\n")}
  DeleteRegKey SHCTX ${app}
  DeleteRegKey SHCTX "Software\\Estudio Creativo\\Capabilities"
  DeleteRegValue SHCTX "Software\\RegisteredApplications" "Estudio Creativo"
${notify}
!macroend
`;
}

/** Android: filtros de la actividad principal; setup.sh los inserta en el manifiesto generado. */
export function intentFilters() {
  const actions = (list) => list.map((a) => `    <action android:name="android.intent.action.${a}" />`).join("\n");
  const mimes = others.concat(own).flatMap((g) => g.mime);
  const byType = `<intent-filter>
${actions(["VIEW", "SEND", "SEND_MULTIPLE"])}
    <category android:name="android.intent.category.DEFAULT" />
${[...new Set(mimes)].map((m) => `    <data android:mimeType="${xml(m)}" />`).join("\n")}
</intent-filter>`;
  // Muchos exploradores mandan PSD, RAW y .estudio como «binario»: ahí se decide por la extensión.
  // pathPattern no retrocede: hay que repetir el patrón para nombres con varios puntos.
  const patterns = groups
    .filter((g) => g.androidByExtension)
    .flatMap((g) => g.ext)
    .flatMap((e) => [e, e.toUpperCase()].filter((v, i, a) => a.indexOf(v) === i))
    .flatMap((e) =>
      ["", "\\\\..*", "\\\\..*\\\\..*", "\\\\..*\\\\..*\\\\..*"].map((dots) => `    <data android:pathPattern=".*${dots}\\\\.${e}" />`),
    );
  const byExtension = `<intent-filter>
${actions(["VIEW"])}
    <category android:name="android.intent.category.DEFAULT" />
    <category android:name="android.intent.category.BROWSABLE" />
    <data android:scheme="content" />
    <data android:scheme="file" />
    <data android:host="*" />
    <data android:mimeType="application/octet-stream" />
    <data android:mimeType="application/zip" />
${patterns.join("\n")}
</intent-filter>`;
  return `${byType}\n${byExtension}\n`;
}

export const outputs = () => ({
  "apps/desktop/src-tauri/tauri.macos.conf.json": macConfig(),
  "apps/desktop/src-tauri/Info.plist": infoPlist(),
  "apps/desktop/src-tauri/windows/file-associations.nsh": nsisHooks(),
  "scripts/android/intent-filters.xml": intentFilters(),
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes("--check");
  for (const [path, text] of Object.entries(outputs())) {
    if (check) {
      if (readFileSync(root + path, "utf8") !== text) {
        console.error(`${path} está desactualizado: corre node scripts/file-types.mjs`);
        process.exitCode = 1;
      }
    } else {
      mkdirSync(dirname(root + path), { recursive: true });
      writeFileSync(root + path, text);
      console.log(path);
    }
  }
}
