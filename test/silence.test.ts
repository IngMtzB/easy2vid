import { describe, expect, test } from "vitest";
import { detectSilences, parseLevels, parseSilences, pickThreshold, silenceCuts } from "../server/silence.ts";
import { FIXTURE, TRUTH } from "./harness.ts";

describe("umbral relativo a la grabación", () => {
  const recording = (speech: number, floor: number, share: number) =>
    Array.from({ length: 1000 }, (_, i) => (i % 1000 < share * 1000 ? speech : floor) + ((i * 7) % 5) * 0.4);

  test("un celular con media de -30 dB y pausas a -38 da un umbral entre las pausas y el habla", () => {
    const levels = recording(-24, -38, 0.5);
    const threshold = pickThreshold(levels);
    // Las pausas llegan a -36,4 con su ruido y el habla baja hasta -24.
    expect(threshold).toBeGreaterThan(-36.4);
    expect(threshold).toBeLessThan(-24);
  });

  test("una grabación fuerte y limpia da un umbral más bajo que una de poca señal", () => {
    expect(pickThreshold(recording(-14, -60, 0.8))).toBeLessThan(pickThreshold(recording(-30, -45, 0.8)));
  });

  test("sin datos usa un valor razonable y el silencio digital cuenta como piso", () => {
    expect(pickThreshold([])).toBe(-40);
    expect(parseLevels("lavfi.astats.Overall.RMS_level=-inf\nlavfi.astats.Overall.RMS_level=-20.5")).toEqual([
      -90, -20.5,
    ]);
  });
});

describe("parseSilences", () => {
  test("lee inicios y finales, y cierra la pausa que llega al final del archivo", () => {
    const log = [
      "[silencedetect @ 0x1] silence_start: 2.136",
      "[silencedetect @ 0x1] silence_end: 2.736 | silence_duration: 0.6",
      "[silencedetect @ 0x1] silence_start: 36.5",
    ].join("\n");
    expect(parseSilences(log, 37.667)).toEqual([
      { start: 2.136, end: 2.736 },
      { start: 36.5, end: 37.667 },
    ]);
  });
});

describe("silenceCuts", () => {
  const found = [
    { start: 1, end: 1.3 },
    { start: 5, end: 7 },
  ];
  test("solo las pausas largas, dejando el margen a cada lado", () => {
    const cuts = silenceCuts({ found, minDuration: 0.5, margin: 0.2 }, "es");
    expect(cuts).toMatchObject([
      { type: "silence", start: 5.2, end: 6.8, on: true, edited: false, reason: "Pausa de 2 s" },
    ]);
    expect(silenceCuts({ found, minDuration: 0.2, margin: 0.2 }, "en")).toHaveLength(1); // 0.3 s con margen queda en 0
    expect(silenceCuts({ found, minDuration: 0.2, margin: 0.05 }, "en").map((c) => c.reason)).toEqual([
      "Pause of 0.3 s",
      "Pause of 2 s",
    ]);
  });
  test("sin medir todavía no hay cortes", () => {
    expect(silenceCuts({ found: null, minDuration: 0.5, margin: 0 }, "es")).toEqual([]);
  });
});

test("detecta en el audio del clip sintético las pausas reales, con sus tiempos", async () => {
  const found = await detectSilences(FIXTURE, TRUTH.duration, new AbortController().signal);
  const truth = TRUTH.segments.filter((s) => s.kind === "silence" && s.end - s.start >= 0.5);
  expect(truth.length).toBeGreaterThanOrEqual(5);
  for (const real of truth) {
    const hit = found.find((f) => Math.abs(f.start - real.start) < 0.15 && Math.abs(f.end - real.end) < 0.15);
    expect(hit, `pausa ${real.start}-${real.end}`).toBeDefined();
  }
  // Nada de lo largo que se detecte cae sobre el habla.
  for (const f of found.filter((f) => f.end - f.start >= 0.5))
    expect(truth.some((real) => f.start >= real.start - 0.15 && f.end <= real.end + 0.15)).toBe(true);
}, 60_000);
