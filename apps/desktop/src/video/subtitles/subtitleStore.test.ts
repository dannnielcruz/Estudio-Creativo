import { describe, expect, it, vi } from "vitest";
import { trackedTasks } from "../../busy";

// Actualizar reinicia la app: la descarga del modelo y la transcripción deben contar como trabajo en curso (ADR 0066).
const seen: string[][] = [];
const note = () => void seen.push(trackedTasks());
let fail = false;

vi.mock("./engine", () => ({
  downloadModel: async () => { note(); if (fail) throw "sin red"; },
  listModels: async () => [],
  transcribeChunk: async () => { note(); if (fail) throw "se cayó"; return { words: [], language: "es" }; },
  releaseSpeech: async () => {},
  cancelSpeech: async () => {},
  deleteModel: async () => {},
}));
vi.mock("./audio", () => ({
  RATE: 16000,
  audioJobs: () => [{ clip: { start: 0 } }],
  jobsEnd: () => 1,
  createMixer: () => async () => new Float32Array(16000),
  isSilent: () => false,
  quietCut: (a: Float32Array) => a.length,
}));
vi.mock("../../store", () => ({ useApp: { getState: () => ({ doc: { id: "d", width: 1080, height: 1920, timeline: { tracks: [], media: [], fps: 30 } }, toast: () => {} }) } }));
vi.mock("../videoStore", () => ({ edit: () => {}, player: { pause: () => {}, refresh: () => {}, time: 0 }, useVideo: { getState: () => ({}), setState: () => {} } }));

const store = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });

describe("trabajos largos de los subtítulos", () => {
  it.each([false, true])("la descarga y la transcripción cuentan mientras duran (con fallo: %s)", async (failing) => {
    const { getModel, transcribe } = await import("./subtitleStore");
    fail = failing;
    seen.length = 0;
    await getModel("small");
    expect(trackedTasks()).toEqual([]);
    await transcribe();
    expect(seen).toEqual([["la descarga del modelo de subtítulos"], ["una transcripción de subtítulos"]]);
    expect(trackedTasks()).toEqual([]);
  });
});
