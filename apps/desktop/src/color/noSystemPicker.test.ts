import { describe, expect, it } from "vitest";

const files = import.meta.glob(["../**/*.{ts,tsx}", "!../**/*.test.*"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;

describe("el selector de color del sistema no vuelve a entrar", () => {
  it("nadie usa input de tipo color ni EyeDropper: se usa ColorControl (src/color)", () => {
    const banned = [/type\s*[=:]\s*\{?\s*["'`]color["'`]/, /new\s+(window\.)?EyeDropper\b/, /showPicker\s*\(/];
    expect(Object.keys(files).length).toBeGreaterThan(50);
    expect(Object.keys(files).filter((f) => banned.some((re) => re.test(files[f])))).toEqual([]);
  });
});
