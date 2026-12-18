import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { HISTORY_MAX } from "../server/edits.ts";
import { silenceReason } from "../server/silence.ts";
import type { Edit } from "../shared/api.ts";
import { fixedTranscriber, startApp } from "./harness.ts";

let t: Awaited<ReturnType<typeof startApp>>;
let release: () => void = () => {};
let slow = false;
beforeAll(async () => {
  t = await startApp({
    transcribe: async (...args) => {
      if (slow) await new Promise<void>((resolve) => (release = resolve));
      return fixedTranscriber(...args);
    },
  });
});
afterAll(() => t.close());

const manual = (start: number, end: number, extra: object = {}) => ({
  type: "manual",
  start,
  end,
  reason: "a mano",
  ...extra,
});
const durations = async (id: string) => {
  const html = (await t.call("GET", `/api/videos/${id}/composition/`)).body.toString();
  return [...html.matchAll(/<video[^>]*data-duration="([\d.]+)"/g)].map((m) => Number(m[1]));
};

describe("PATCH /edit", () => {
  test("exige la revisión que se leyó y responde 409 si cambió mientras tanto", async () => {
    const v = await t.video();
    const { revision } = await v.edit();
    expect((await t.patch(`/api/videos/${v.id}/edit`, { cutTypes: { silence: false } })).status).toBe(400);
    expect((await t.patch(`/api/videos/${v.id}/edit`, { revision: "1", format: "16:9" })).status).toBe(200);
    const stale = await t.patch(`/api/videos/${v.id}/edit`, { revision, format: "9:16" });
    expect([stale.status, t.json(stale).error.code]).toEqual([409, "revision_conflict"]);
    expect((await v.edit()).format).toBe("16:9");
  });

  test("dos cambios con la misma revisión: uno se aplica y el otro recibe 409", async () => {
    const v = await t.video();
    const { revision } = await v.edit();
    const both = await Promise.all([
      t.patch(`/api/videos/${v.id}/edit`, { revision, crop: 0.2 }),
      t.patch(`/api/videos/${v.id}/edit`, { revision, crop: 0.9 }),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await v.edit()).revision).toBe(revision + 1);
  });

  test.each([
    ["rango fuera del video", { cuts: [manual(5, 99)] }],
    ["inicio no menor que el final", { cuts: [manual(5, 5)] }],
    ["rango invertido", { cuts: [manual(8, 2)] }],
    ["número que no es número", { cuts: [manual("1" as unknown as number, Number.NaN)] }],
    ["id desconocido", { cuts: [manual(1, 2, { id: "0123456789abcdef" })] }],
    ["agregar un corte que no es manual", { cuts: [manual(1, 2, { type: "retake" })] }],
    ["tipo de corte desconocido", { cutTypes: { nada: true } }],
    ["interruptor que no es booleano", { cutTypes: { silence: "si" } }],
    ["margen negativo", { silence: { margin: -1 } }],
    ["formato desconocido", { format: "1:1" }],
    ["recorte fuera de 0 a 1", { crop: 1.5 }],
    ["estilo desconocido", { subtitleStyle: { preset: "neon" } }],
    ["posición fuera de rango", { subtitleStyle: { y: 2 } }],
    ["subtítulo con id desconocido", { groups: [{ id: "0123456789abcdef", text: "x" }] }],
  ])("rechaza %s y no cambia nada", async (_name, change) => {
    const v = await t.video();
    const before = await v.edit();
    const response = await v.patchEdit(change);
    expect([response.status, t.json(response).error.code]).toEqual([400, "invalid_request"]);
    expect(await v.edit()).toEqual(before);
  });

  test("restaurar un corte y mover su borde cambian la composición", async () => {
    const v = await t.video();
    await v.patchEdit({ cuts: [manual(5, 8)] });
    expect(await durations(v.id)).toEqual([5, expect.closeTo(v.id ? 37.667 - 8 : 0, 1)]);
    const [cut] = (await v.edit()).cuts;
    expect(cut).toMatchObject({ type: "manual", edited: true, on: true });

    await v.patchEdit({ cuts: [{ ...cut, on: false }] });
    expect(await durations(v.id)).toHaveLength(1);

    await v.patchEdit({ cuts: [{ ...cut, on: true, end: 10 }] });
    expect((await durations(v.id))[0]).toBe(5);
    expect((await durations(v.id))[1]).toBeCloseTo(37.667 - 10, 1);
  });

  test("al mover el borde de un silencio, su motivo dice lo que dura ahora; uno escrito a mano no cambia", async () => {
    const v = await t.video();
    await v.job("cuts", { methods: ["silence"] });
    const [silence] = (await v.edit()).cuts;
    expect(silence?.reason).toMatch(/^Pausa de /);
    await v.patchEdit({
      cuts: (await v.edit()).cuts.map((c) => (c.id === silence?.id ? { ...c, end: c.end + 1.4 } : c)),
    });
    const moved = (await v.edit()).cuts.find((c) => c.id === silence?.id);
    expect(moved?.reason).toBe(silenceReason("es", (moved?.end ?? 0) - (moved?.start ?? 0)));
    expect(moved?.reason).not.toBe(silence?.reason);
    await v.patchEdit({
      cuts: (await v.edit()).cuts.map((c) => (c.id === silence?.id ? { ...c, end: c.end - 0.3, reason: "mío" } : c)),
    });
    expect((await v.edit()).cuts.find((c) => c.id === silence?.id)?.reason).toBe("mío");
  });

  test("solo los cortes manuales se pueden quitar", async () => {
    const v = await t.video();
    await v.job("cuts", { methods: ["silence"] });
    const edit = await v.edit();
    const dropped = await v.patchEdit({ cuts: edit.cuts.slice(1) });
    expect(dropped.status).toBe(400);
    await v.patchEdit({ cuts: [...edit.cuts, manual(0.1, 0.4)] });
    const withManual = await v.edit();
    const manualCut = withManual.cuts.find((c) => c.type === "manual");
    expect((await v.patchEdit({ cuts: withManual.cuts.filter((c) => c !== manualCut) })).status).toBe(200);
    expect((await v.edit()).cuts).toHaveLength(edit.cuts.length);
  });
});

describe("deshacer", () => {
  test("vuelve a la revisión anterior, también varias veces, y sobrevive a recargar", async () => {
    const v = await t.video();
    await v.patchEdit({ cuts: [manual(5, 8)] });
    await v.patchEdit({ format: "16:9" });
    const afterTwo = await v.edit();
    expect(afterTwo.format).toBe("16:9");

    const first = t.json(await t.post(`/api/videos/${v.id}/undo`, {})) as Edit;
    expect([first.format, first.cuts.length, first.revision]).toEqual(["9:16", 1, afterTwo.revision + 1]);

    // Otra instancia del servidor sobre la misma carpeta: es lo que pasa al reiniciar y recargar la página.
    const again = await startApp(undefined, t.home);
    try {
      const reloaded = await again.call("GET", `/api/videos/${v.id}/edit`);
      expect(again.json(reloaded).cuts).toHaveLength(1);
      expect(reloaded.headers["x-undo-depth"]).toBe("1");
      expect(again.json(await again.post(`/api/videos/${v.id}/undo`, {})).cuts).toHaveLength(0);
    } finally {
      await again.close();
    }
    const last = await t.post(`/api/videos/${v.id}/undo`, {});
    expect([last.status, t.json(last).error.code]).toEqual([409, "nothing_to_undo"]);
  });

  test("el historial en disco tiene un tope", async () => {
    const v = await t.video();
    for (let i = 0; i < HISTORY_MAX + 5; i++) await v.patchEdit({ crop: (i % 10) / 10 });
    expect(await readdir(join(v.dir, "history"))).toHaveLength(HISTORY_MAX);
  });
});

describe("un trabajo que termina no pisa lo que la persona cambió mientras tanto", () => {
  test("la transcripción llega sobre la edición vigente", async () => {
    const v = await t.video();
    slow = true;
    const started = t.json(await t.post(`/api/videos/${v.id}/jobs`, { type: "transcribe" }));
    await expect.poll(async () => t.json(await t.call("GET", `/api/jobs/${started.id}`)).status).toBe("running");
    const mine = await v.edit();
    await v.patchEdit({ cuts: [manual(5, 8)], format: "16:9", crop: 0.1 });
    slow = false;
    release();
    await expect.poll(async () => t.json(await t.call("GET", `/api/jobs/${started.id}`)).status).toBe("done");

    const edit = await v.edit();
    expect(edit.words.length).toBeGreaterThan(50);
    expect(edit.cuts).toHaveLength(1);
    expect([edit.format, edit.crop]).toEqual(["16:9", 0.1]);
    // Quien leyó antes de que el trabajo terminara se entera con un 409 y no pisa nada.
    const stale = await t.patch(`/api/videos/${v.id}/edit`, { revision: mine.revision, crop: 0.9 });
    expect(stale.status).toBe(409);
    expect((await v.edit()).crop).toBe(0.1);
  });
});
