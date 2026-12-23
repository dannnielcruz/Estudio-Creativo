import { describe, expect, it } from "vitest";
import { strokeLatency } from "./latency";

describe("retraso del trazo", () => {
  it("pide al menos cinco muestras", () => expect(strokeLatency([1, 2, 3])).toBeNull());
  it("da mediana y percentil 95", () => expect(strokeLatency([10, 30, 20, 50, 40])).toEqual({ median: 30, p95: 50 }));
});
