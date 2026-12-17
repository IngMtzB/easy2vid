import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { AppError } from "../server/errors.ts";
import { fixedTranscriber, startApp, TRANSCRIPT } from "./harness.ts";

let t: Awaited<ReturnType<typeof startApp>>;
let failing = false;
beforeAll(async () => {
  t = await startApp({
    transcribe: async (...args) => {
      if (failing) throw new AppError("whisper_unavailable", "no whisper");
      return fixedTranscriber(...args);
    },
  });
});
afterAll(() => t.close());

describe("proyectos con idioma, glosario y programa", () => {
  test("un proyecto nuevo trae valores por defecto y uno viejo también", async () => {
    const created = t.json(await t.post("/api/projects", { name: "A" }));
    expect(created).toMatchObject({ language: "es", glossary: [], provider: "claude" });
    const old = { id: "0123456789abcdef", name: "Viejo", createdAt: "2026-01-01T00:00:00.000Z" };
    await mkdir(join(t.home, "projects", old.id), { recursive: true });
    await writeFile(join(t.home, "projects", old.id, "project.json"), JSON.stringify(old));
    const list = t.json(await t.call("GET", "/api/projects"));
    expect(list).toContainEqual(expect.objectContaining({ ...old, language: "es", glossary: [], provider: "claude" }));
  });

  test("PATCH cambia los ajustes, limpia el glosario y rechaza lo desconocido", async () => {
    const { id } = t.json(await t.post("/api/projects", { name: "B" }));
    const changed = await t.patch(`/api/projects/${id}`, {
      language: "en",
      provider: "gemini",
      glossary: [" Claude ", "", "Claude", "Vivero  Espinaverde"],
    });
    expect(t.json(changed)).toMatchObject({
      language: "en",
      provider: "gemini",
      glossary: ["Claude", "Vivero Espinaverde"],
      name: "B",
    });
    for (const body of [{ provider: "gpt" }, { language: "fr" }, { glossary: [{}] }, { name: " " }])
      expect((await t.patch(`/api/projects/${id}`, body)).status).toBe(400);
    expect((await t.patch("/api/projects/fedcba9876543210", { language: "es" })).status).toBe(404);
  });
});

test("health informa de whisper, claude y gemini", async () => {
  const { tools } = t.json(await t.call("GET", "/api/health"));
  expect(Object.keys(tools).sort()).toEqual(["claude", "ffmpeg", "gemini", "hyperframes", "whisper"]);
  for (const tool of Object.values(tools))
    expect(tool).toEqual({
      available: expect.any(Boolean),
      version: expect.toSatisfy((v) => v === null || typeof v === "string"),
    });
});

describe("edit.json de la base", () => {
  test("una versión 1 sigue abriendo con valores por defecto", async () => {
    const v = await t.video();
    const v1 = {
      version: 1,
      revision: 4,
      createdAt: "2026-01-01T00:00:00.000Z",
      source: (await v.edit()).source,
      format: "16:9",
    };
    await writeFile(join(v.dir, "edit.json"), JSON.stringify(v1));
    expect(await v.edit()).toMatchObject({ version: 2, revision: 4, format: "16:9", crop: 0.5, words: [], cuts: [] });
  });
});

describe("transcribir", () => {
  test("guarda las palabras con id y escribe el término del glosario como lo escribió la persona", async () => {
    const v = await t.video({ glossary: ["Espinaverde"] });
    const job = await v.job("transcribe");
    expect(job).toMatchObject({ type: "transcribe", status: "done", progress: 1, error: null });
    const { words, revision } = await v.edit();
    expect(words).toHaveLength(TRANSCRIPT.length);
    expect(words.map((w) => w.id)).toEqual(TRANSCRIPT.map((_, i) => `w${i}`));
    expect(words.find((w) => /espinaverde/i.test(w.text))?.text).toBe("Espinaverde");
    expect(revision).toBeGreaterThan(1);
    const stored = JSON.parse(await readFile(join(v.dir, "edit.json"), "utf8"));
    expect(stored.words).toEqual(words);
  });

  test("sin glosario deja el texto como lo oyó whisper", async () => {
    const v = await t.video();
    await v.job("transcribe");
    expect((await v.edit()).words.find((w) => /espinaverde/i.test(w.text))?.text).toBe("espinaverde");
  });

  test("si whisper falla se dice por qué y la edición no cambia", async () => {
    const v = await t.video();
    const before = await v.edit();
    failing = true;
    const job = await v.job("transcribe");
    failing = false;
    expect(job).toMatchObject({ status: "failed", error: { code: "whisper_unavailable" } });
    expect(await v.edit()).toEqual(before);
  });

  test("pedirla dos veces a la vez da el mismo trabajo", async () => {
    const v = await t.video();
    const [a, b] = [
      t.json(await t.post(`/api/videos/${v.id}/jobs`, { type: "transcribe" })),
      t.json(await t.post(`/api/videos/${v.id}/jobs`, { type: "transcribe" })),
    ];
    expect(a.id).toBe(b.id);
    expect((await t.post(`/api/videos/${v.id}/jobs`, { type: "otra" })).status).toBe(400);
  });
});
