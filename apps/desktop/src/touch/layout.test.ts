import { describe, expect, it } from "vitest";
import { layoutFor } from "./touchStore";

describe("layoutFor", () => {
  it("automático: tablet táctil sin ratón; con ratón (DeX) escritorio", () => {
    expect(layoutFor("auto", true, false)).toBe("tablet");
    expect(layoutFor("auto", true, true)).toBe("desktop");
    expect(layoutFor("auto", false, false)).toBe("desktop");
  });
  it("manual gana siempre", () => {
    expect(layoutFor("on", false, true)).toBe("tablet");
    expect(layoutFor("off", true, false)).toBe("desktop");
  });
});
