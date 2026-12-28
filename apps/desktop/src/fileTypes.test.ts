import { describe, expect, it } from "vitest";
import types from "../file-types.json";
import { RAW_EXTENSIONS } from "./rawExt";
import { FILE_EXTENSIONS, fileKind, mimeFor } from "./fileTypes";
// @ts-expect-error script sin tipos
import { outputs } from "../../../scripts/file-types.mjs";

const committed = import.meta.glob(["../src-tauri/tauri.macos.conf.json", "../src-tauri/Info.plist", "../src-tauri/windows/file-associations.nsh", "../../../scripts/android/intent-filters.xml"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const committedText = (path: string) => Object.entries(committed).find(([k]) => path.endsWith(k.replace(/^(\.\.\/)+/, "")))?.[1];

describe("formatos que se abren desde el sistema", () => {
  it("cubre todos los RAW que la app sabe leer", () => {
    const raw = types.groups.find((g) => g.id === "raw")!.ext;
    expect(RAW_EXTENSIONS.filter((e) => !raw.includes(e))).toEqual([]);
  });

  it("no repite extensiones y cada una sabe cómo abrirse y su tipo", () => {
    expect(new Set(FILE_EXTENSIONS).size).toBe(FILE_EXTENSIONS.length);
    for (const e of FILE_EXTENSIONS) {
      expect(fileKind(`a.${e.toUpperCase()}`), e).toBeTruthy();
      expect(mimeFor(`a.${e}`), e).toContain("/");
    }
    expect(fileKind("notas.txt")).toBeNull();
    expect(mimeFor("foto.PNG")).toBe("image/png");
  });

  it("los registros de cada sistema están al día (node scripts/file-types.mjs)", () => {
    for (const [path, text] of Object.entries(outputs() as Record<string, string>))
      expect(committedText(path), path).toBe(text);
  });

  it("en Windows no toma el lugar de predeterminada", () => {
    const nsh = (outputs() as Record<string, string>)["apps/desktop/src-tauri/windows/file-associations.nsh"];
    expect(nsh).not.toMatch(/Software\\Classes\\\.\w+" "" /);
  });
});
