import { describe, expect, test } from "vitest";
import type { Cut } from "../shared/api.ts";
import {
  activeCuts,
  finalDuration,
  finalToSource,
  keptRanges,
  mergeRanges,
  sourceToFinal,
} from "../shared/timeline.ts";

describe("mergeRanges", () => {
  test("une los que se traslapan o se tocan y descarta los de largo cero o invertidos", () => {
    expect(
      mergeRanges([
        { start: 5, end: 7 },
        { start: 1, end: 3 },
        { start: 2, end: 4 },
        { start: 4, end: 4.5 },
        { start: 9, end: 9 },
        { start: 8, end: 6 },
        { start: 5.5, end: 6 },
      ]),
    ).toEqual([
      { start: 1, end: 4.5 },
      { start: 5, end: 7 },
    ]);
  });
});

describe("activeCuts", () => {
  const cut = (type: Cut["type"], on: boolean): Cut => ({
    id: type,
    type,
    start: 1,
    end: 2,
    reason: "",
    on,
    edited: false,
  });
  const types = { silence: true, retake: false, filler: true, loose: true, manual: true };
  test("rige solo si el corte y su tipo están encendidos", () => {
    const cuts = [cut("silence", true), cut("silence", false), cut("retake", true), cut("manual", true)];
    expect(activeCuts({ cuts, cutTypes: types })).toHaveLength(2);
  });
});

describe("keptRanges", () => {
  test("sin cortes queda todo", () => {
    expect(keptRanges(10, [])).toEqual([{ start: 0, end: 10, at: 0 }]);
  });

  test("cortes traslapados dan los mismos tramos que su unión", () => {
    const a = keptRanges(20, [
      { start: 2, end: 6 },
      { start: 4, end: 9 },
    ]);
    expect(a).toEqual(keptRanges(20, [{ start: 2, end: 9 }]));
    expect(a).toEqual([
      { start: 0, end: 2, at: 0 },
      { start: 9, end: 20, at: 2 },
    ]);
  });

  test("un corte al inicio, al final o que cubre todo", () => {
    expect(keptRanges(10, [{ start: 0, end: 3 }])).toEqual([{ start: 3, end: 10, at: 0 }]);
    expect(keptRanges(10, [{ start: 8, end: 12 }])).toEqual([{ start: 0, end: 8, at: 0 }]);
    expect(keptRanges(10, [{ start: -1, end: 11 }])).toEqual([]);
  });

  test("un tramo conservado más corto que un cuadro se descarta", () => {
    const kept = keptRanges(10, [
      { start: 2, end: 4 },
      { start: 4.005, end: 6 },
    ]);
    expect(kept.map((k) => [k.start, k.end])).toEqual([
      [0, 2],
      [6, 10],
    ]);
  });
});

describe("tiempo del original y tiempo final", () => {
  const kept = keptRanges(20, [
    { start: 2, end: 5 },
    { start: 10, end: 12 },
  ]);

  test("la duración final resta lo cortado", () => {
    expect(finalDuration(kept)).toBe(15);
  });

  test("de original a final", () => {
    expect([0, 1, 2, 3.5, 5, 7, 10, 11, 12, 20].map((t) => sourceToFinal(kept, t))).toEqual([
      0, 1, 2, 2, 2, 4, 7, 7, 7, 15,
    ]);
  });

  test("de final a original y de vuelta, sobre lo conservado", () => {
    expect([0, 1, 2, 4, 7, 14, 15, 99].map((f) => finalToSource(kept, f))).toEqual([0, 1, 5, 7, 12, 19, 20, 20]);
    for (const t of [0.3, 6, 8.2, 15, 19.9]) expect(finalToSource(kept, sourceToFinal(kept, t))).toBeCloseTo(t);
  });

  test("restaurar un corte no mueve lo que está antes ni lo posterior respecto del original", () => {
    const cuts = [
      { start: 2, end: 5 },
      { start: 10, end: 12 },
    ];
    const word = { start: 14, end: 15 };
    const before = keptRanges(20, cuts);
    const restored = keptRanges(20, cuts.slice(0, 1));
    // La palabra sigue pegada a su momento del audio aunque su hora final cambie.
    expect(finalToSource(before, sourceToFinal(before, word.start))).toBe(14);
    expect(finalToSource(restored, sourceToFinal(restored, word.start))).toBe(14);
    expect(sourceToFinal(restored, word.start) - sourceToFinal(before, word.start)).toBe(2);
  });

  test("sin nada que conservar todo da cero", () => {
    expect([sourceToFinal([], 5), finalToSource([], 5), finalDuration([])]).toEqual([0, 0, 0]);
  });
});
