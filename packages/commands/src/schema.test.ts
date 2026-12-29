import { BLEND_MODES } from "@estudio/document";
import { describe, expect, it } from "vitest";
import cases from "../fixtures/requests.json";
import { BLEND_MODE_NAMES, jsonSchema, parseRequest, request, response } from "./index";

/** Los mismos casos que lee la prueba de Rust (`src-tauri/src/command_schema.rs`). */
const build = (c: (typeof cases)[number]) =>
  "repeatCommands" in c ? { ...c.request, commands: Array(c.repeatCommands).fill(c.request.commands[0]) } : c.request;

describe("contrato de comandos", () => {
  it.each(cases)("$name", (c) => {
    expect(parseRequest(build(c)).ok).toBe(c.valid);
  });

  it("el error dice qué comando y qué campo fallaron", () => {
    const base = build(cases[0]);
    const parsed = parseRequest({ ...base, commands: [base.commands[0], { type: "layer.setOpacity", layerId: "a", opacity: 2 }] });
    expect(parsed).toMatchObject({
      ok: false,
      error: { code: "invalid_request", commandIndex: 1, issues: [{ path: "commands.1.opacity" }] },
    });
  });

  it("los modos de mezcla son los del documento", () => {
    expect([...BLEND_MODE_NAMES]).toEqual(BLEND_MODES);
  });

  it("el JSON Schema guardado está al día (se regenera con `pnpm --filter @estudio/commands schema`)", async () => {
    await expect(jsonSchema(request)).toMatchFileSnapshot("../schema/request.schema.json");
    await expect(jsonSchema(response)).toMatchFileSnapshot("../schema/response.schema.json");
  });
});
