import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { mergeDetected } from "../server/cuts.ts";
import type { Cut, Edit } from "../shared/api.ts";
import { activeCuts, finalDuration, keptRanges } from "../shared/timeline.ts";
import { fixedTranscriber, startApp, TRUTH } from "./harness.ts";

let t: Awaited<ReturnType<typeof startApp>>;
beforeAll(async () => {
  t = await startApp({ transcribe: fixedTranscriber });
});
afterAll(() => t.close());

const finalOf = (edit: Edit) => finalDuration(keptRanges(edit.source.duration, activeCuts(edit)));
const sha = async (file: string) =>
  createHash("sha256")
    .update(await readFile(file))
    .digest("hex");

describe("silencios", () => {
  test("marca las pausas conocidas y la duración final baja lo que suman, menos los márgenes", async () => {
    const v = await t.video();
    const original = await sha(join(v.dir, "original.mp4"));
    const job = await v.job("cuts", { methods: ["silence"] });
    expect(job).toMatchObject({ type: "cuts", status: "done", methods: ["silence"] });
    const edit = await v.edit();
    const pauses = TRUTH.segments.filter((s) => s.kind === "silence" && s.end - s.start >= 0.5);
    expect(edit.cuts).toHaveLength(pauses.length);
    expect(edit.cuts.every((c) => c.type === "silence" && c.on && !c.edited && c.reason)).toBe(true);

    const expected = pauses.reduce((sum, p) => sum + (p.end - p.start - 2 * edit.silence.margin), 0);
    expect(edit.source.duration - finalOf(edit)).toBeCloseTo(expected, 1);
    expect(await sha(join(v.dir, "original.mp4"))).toBe(original);
  });

  test("apagar el interruptor de silencios devuelve la duración original y el archivo no cambia", async () => {
    const v = await t.video();
    await v.job("cuts", { methods: ["silence"] });
    const before = await v.edit();
    expect(finalOf(before)).toBeLessThan(before.source.duration - 3);
    const off = await v.patchEdit({ cutTypes: { silence: false } });
    expect(off.status).toBe(200);
    const after = await v.edit();
    expect(finalOf(after)).toBeCloseTo(after.source.duration, 6);
    expect(after.cuts).toEqual(before.cuts); // los cortes siguen ahí, solo sin regir
    await v.patchEdit({ cutTypes: { silence: true } });
    expect(finalOf(await v.edit())).toBeCloseTo(finalOf(before), 6);
  });

  test("un margen más grande corta menos, sin volver a oír el audio", async () => {
    const v = await t.video();
    await v.job("cuts", { methods: ["silence"] });
    const before = await v.edit();
    await v.patchEdit({ silence: { margin: 0.4 } });
    const after = await v.edit();
    expect(after.silence.margin).toBe(0.4);
    expect(finalOf(after)).toBeGreaterThan(finalOf(before));
    expect(after.cuts.every((c) => c.type === "silence")).toBe(true);
    await v.patchEdit({ silence: { minDuration: 1 } });
    expect((await v.edit()).cuts).toHaveLength(
      TRUTH.segments.filter((s) => s.kind === "silence" && s.end - s.start >= 1).length,
    );
  });

  test("detectar de nuevo no pisa lo que la persona cambió", async () => {
    const v = await t.video();
    await v.job("cuts", { methods: ["silence"] });
    const [first] = (await v.edit()).cuts;
    await v.patchEdit({ cuts: (await v.edit()).cuts.map((c) => (c.id === first?.id ? { ...c, on: false } : c)) });
    await v.job("cuts", { methods: ["silence"] });
    const cuts = (await v.edit()).cuts;
    expect(cuts.find((c) => c.id === first?.id)).toMatchObject({ on: false, edited: true });
    expect(cuts.filter((c) => c.start < (first?.end ?? 0) && c.end > (first?.start ?? 0))).toHaveLength(1);
    expect(cuts).toHaveLength(TRUTH.segments.filter((s) => s.kind === "silence" && s.end - s.start >= 0.5).length);
  });
});

describe("mergeDetected", () => {
  const cut = (id: string, type: Cut["type"], start: number, end: number, edited = false): Cut => ({
    id,
    type,
    start,
    end,
    reason: "",
    on: true,
    edited,
  });
  test("reemplaza solo los tipos que detecta y deja lo manual y lo tocado", () => {
    const existing = [
      cut("a", "silence", 1, 2),
      cut("b", "silence", 3, 4, true),
      cut("c", "retake", 5, 6),
      cut("d", "manual", 7, 8),
    ];
    const fresh = [cut("n1", "silence", 1, 2.1), cut("n2", "silence", 3.2, 3.8), cut("n3", "silence", 9, 10)];
    expect(mergeDetected(existing, fresh, ["silence"]).map((c) => c.id)).toEqual(["n1", "b", "c", "d", "n3"]);
  });
});
