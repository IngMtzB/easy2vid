import { execFile } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, expect, test } from "vitest";
import { FFMPEG } from "../server/media.ts";
import {
  detectSilences,
  FRAME,
  parseLevels,
  pickThreshold,
  silenceCuts,
  silencesFromLevels,
} from "../server/silence.ts";
import { FIXTURE, TRUTH } from "./harness.ts";

const run = promisify(execFile);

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

  test("niveles por encima de 0 dB (audio recortado) no rompen el histograma", () => {
    const clipped = [...recording(-24, -38, 0.5), 3, 6.5, 12];
    const threshold = pickThreshold(clipped);
    expect(Number.isFinite(threshold)).toBe(true);
    expect(threshold).toBeGreaterThan(-38);
    expect(threshold).toBeLessThan(-24);
  });

  test("sin datos usa un valor razonable y el silencio digital cuenta como piso", () => {
    expect(pickThreshold([])).toBe(-40);
    expect(parseLevels("lavfi.astats.Overall.RMS_level=-inf\nlavfi.astats.Overall.RMS_level=-20.5")).toEqual([
      -90, -20.5,
    ]);
  });
});

describe("silencesFromLevels", () => {
  // Segundos de un nivel, en cuadros de medida.
  const s = (seconds: number, level: number) => Array<number>(Math.round(seconds / FRAME)).fill(level);
  test("tramos bajo el umbral con su tiempo, y la pausa que llega al final", () => {
    const levels = [...s(0.5, -25), ...s(0.4, -45), ...s(0.2, -25), ...s(0.3, -45)];
    expect(silencesFromLevels(levels, -35, 1.4)).toEqual([
      { start: 0.5, end: 0.9 },
      { start: 1.1, end: 1.4 },
    ]);
  });
  test("un salto corto de ruido no parte una pausa, pero una palabra sí", () => {
    expect(silencesFromLevels([...s(0.4, -45), ...s(0.05, -33), ...s(0.4, -45)], -35, 0.85)).toEqual([
      { start: 0, end: 0.85 },
    ]);
    expect(silencesFromLevels([...s(0.4, -45), ...s(0.05, -20), ...s(0.4, -45)], -35, 0.85)).toHaveLength(2);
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

test("con ruido de fondo que sube y baja (celular al aire libre, media -30 dB) halla las pausas y no corta palabras", async () => {
  const dir = mkdtempSync(join(tmpdir(), "e2v-ruido-"));
  const noisy = join(dir, "ruido.wav");
  // La voz del clip sintético a -6 dB más ruido rosa que sube y baja como el viento.
  await run(FFMPEG, [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    "-i",
    FIXTURE,
    "-f",
    "lavfi",
    "-i",
    "anoisesrc=d=37.667:c=pink:a=0.015:r=16000",
    "-filter_complex",
    "[0:a]aresample=16000,volume=-6dB[s];[1:a]volume='1+0.4*sin(2*PI*0.35*t)':eval=frame[n];[s][n]amix=inputs=2:normalize=0[o]",
    "-map",
    "[o]",
    "-c:a",
    "pcm_s16le",
    noisy,
  ]);
  try {
    const found = await detectSilences(noisy, TRUTH.duration, new AbortController().signal);
    const truth = TRUTH.segments.filter((s) => s.kind === "silence" && s.end - s.start >= 0.5);
    const any = TRUTH.segments.filter((s) => s.kind === "silence");
    for (const real of truth) {
      const hit = found.find((f) => Math.abs(f.start - real.start) < 0.25 && Math.abs(f.end - real.end) < 0.25);
      expect(hit, `pausa ${real.start}-${real.end}`).toBeDefined();
    }
    for (const f of found.filter((f) => f.end - f.start >= 0.5))
      expect(any.some((real) => f.start >= real.start - 0.25 && f.end <= real.end + 0.25)).toBe(true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 60_000);
