import { createHash } from "node:crypto";
import { createReadStream, readFileSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { type IncomingMessage, type OutgoingHttpHeaders, request } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { setTimeout as sleep } from "node:timers/promises";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { buildApp } from "../server/app.ts";
import { Jobs } from "../server/jobs.ts";
import { type Probe, readProbe } from "../server/media.ts";
import { writeJson } from "../server/store.ts";

const FIXTURE = "fixtures/sintetico.mp4";
let home: string;
let app: FastifyInstance;
let port: number;

beforeAll(async () => {
  home = await mkdtemp(join(tmpdir(), "easy2vid-"));
  app = await buildApp(home);
  await app.listen({ host: "127.0.0.1", port: 0 });
  port = (app.server.address() as AddressInfo).port;
});
afterAll(async () => {
  await app.close();
  await rm(home, { recursive: true, force: true, maxRetries: 5 });
});

/** Con node:http y no con fetch, que no deja cambiar Host ni manda rutas con "..". */
function call(method: string, path: string, headers: OutgoingHttpHeaders = {}, body?: string | Readable) {
  return new Promise<{ status: number; headers: IncomingMessage["headers"]; body: Buffer }>((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, method, path, headers }, async (res) => {
      const body = Buffer.concat(await res.toArray());
      resolve({ status: res.statusCode ?? 0, headers: res.headers, body });
    });
    req.on("error", reject);
    if (body instanceof Readable) body.pipe(req);
    else req.end(body);
  });
}
const json = (response: { body: Buffer }) => JSON.parse(response.body.toString());
const post = (path: string, body: object, headers = {}) =>
  call("POST", path, { "content-type": "application/json", ...headers }, JSON.stringify(body));
const upload = (project: string, name: string, body: string | Readable) =>
  call(
    "POST",
    `/api/projects/${project}/videos?name=${encodeURIComponent(name)}`,
    { "content-type": "application/octet-stream" },
    body,
  );
const newProject = async (name = "Prueba") => json(await post("/api/projects", { name })).id as string;

describe("acceso", () => {
  test("rechaza un Host ajeno o con otro puerto", async () => {
    for (const host of ["evil.example", `evil.example:${port}`, "127.0.0.1", `localhost:${port + 1}`]) {
      const response = await call("GET", "/api/projects", { host });
      expect([response.status, json(response).error.code], host).toEqual([403, "forbidden_host"]);
    }
    expect((await call("GET", "/api/projects", { host: `localhost:${port}` })).status).toBe(200);
  });

  test("rechaza cambios que vienen de otra página", async () => {
    for (const origin of ["https://evil.example", "null", `http://localhost:${port + 1}`]) {
      const response = await post("/api/projects", { name: "x" }, { origin });
      expect([response.status, json(response).error.code], origin).toEqual([403, "forbidden_origin"]);
    }
    expect((await post("/api/projects", { name: "x" }, { origin: `http://localhost:${port}` })).status).toBe(201);
  });

  test("no sirve archivos fuera de la carpeta del video", async () => {
    await writeFile(join(home, "secreto.txt"), "secreto");
    const project = await newProject();
    const { id } = json(await upload(project, "clip.mp4", createReadStream(FIXTURE)));
    const paths = [
      "/../secreto.txt",
      "/api/videos/../../secreto.txt",
      "/api/videos/%2e%2e%2f%2e%2e/edit",
      `/api/projects/..%2f${project}/videos`,
      `/api/videos/${id}/composition/..%2f..%2f..%2f..%2f..%2fsecreto.txt`,
      `/api/videos/${id}/composition/..%5c..%5c..%5c..%5c..%5csecreto.txt`,
      `/api/videos/${id}/composition/edit.json`,
    ];
    for (const path of paths) {
      const response = await call("GET", path);
      expect([400, 403, 404], path).toContain(response.status);
      expect(response.body.toString(), path).not.toContain("secreto");
    }
  });
});

describe("proyectos", () => {
  test("conserva acentos y comillas", async () => {
    const name = `Cactáceas "raras" de <b>José</b> & Ñandú 'n 日本`;
    const id = await newProject(`  ${name} `);
    expect(json(await call("GET", "/api/projects"))).toContainEqual(
      expect.objectContaining({ id, name, videoCount: 0 }),
    );
  });

  test("rechaza un nombre vacío", async () => {
    const response = await post("/api/projects", { name: "   " });
    expect([response.status, json(response).error.code]).toEqual([400, "invalid_request"]);
  });
});

describe("importar", () => {
  test("guarda el clip sintético con su edit.json y permite saltar dentro del video", async () => {
    const project = await newProject();
    const created = await upload(project, "Mi clip.MP4", createReadStream(FIXTURE));
    expect(created.status).toBe(201);
    const { id } = json(created);

    const dir = join(home, "projects", project, "videos", id);
    const edit = JSON.parse(await readFile(join(dir, "edit.json"), "utf8"));
    const { duration } = JSON.parse(readFileSync("fixtures/sintetico.json", "utf8"));
    expect(edit).toMatchObject({
      version: 2,
      revision: 1,
      createdAt: expect.any(String),
      source: {
        file: "original.mp4",
        name: "Mi clip.MP4",
        duration: expect.closeTo(duration, 2),
        width: 720,
        height: 1280,
        fps: 30,
      },
      format: "9:16",
      crop: 0.5,
      words: [],
      cuts: [],
    });
    expect(json(await call("GET", `/api/videos/${id}/edit`))).toEqual(edit);
    expect(json(await call("GET", `/api/projects/${project}/videos`))).toEqual([
      { id, edit, jobs: [], exported: false, exportedRevision: null },
    ]);

    const original = readFileSync(FIXTURE);
    const sha = (data: Buffer) => createHash("sha256").update(data).digest("hex");
    expect(sha(await readFile(join(dir, "original.mp4")))).toBe(sha(original));

    const range = await call("GET", `/api/videos/${id}/composition/original.mp4`, { range: "bytes=100-199" });
    expect(range.status).toBe(206);
    expect(range.headers["content-range"]).toBe(`bytes 100-199/${original.length}`);
    expect(range.body.equals(original.subarray(100, 200))).toBe(true);
  });

  test("un archivo que no es video se rechaza sin dejar rastro", async () => {
    const project = await newProject();
    for (const content of ["esto no es un video", ""]) {
      const response = await upload(project, "falso.mp4", content);
      expect([response.status, json(response).error.code]).toEqual([400, "unreadable_file"]);
    }
    expect(json(await call("GET", `/api/projects/${project}/videos`))).toEqual([]);
    expect(await readdir(join(home, "tmp"))).toEqual([]);
  });

  test("una copia cancelada a la mitad no deja rastro", async () => {
    const project = await newProject();
    const req = request({
      host: "127.0.0.1",
      port,
      method: "POST",
      path: `/api/projects/${project}/videos?name=clip.mp4`,
      headers: { "content-type": "application/octet-stream", "content-length": 1_000_000 },
    });
    req.on("error", () => {});
    req.write(Buffer.alloc(200_000));
    const pending = () => readdir(join(home, "tmp"));
    await expect.poll(pending).toHaveLength(1);
    req.destroy();
    await expect.poll(pending).toHaveLength(0);
    expect(json(await call("GET", `/api/projects/${project}/videos`))).toEqual([]);
  });

  test("un proyecto inexistente da 404", async () => {
    expect((await upload("0123456789abcdef", "clip.mp4", "x")).status).toBe(404);
  });
});

describe("readProbe", () => {
  const video = { codec_type: "video", width: 1920, height: 1080, avg_frame_rate: "30000/1001" };
  const audio = { codec_type: "audio" };
  const probe = (streams: Probe["streams"], duration = "10.5"): Probe => ({ format: { duration }, streams });

  test("lee duración, medidas y velocidad", () => {
    expect(readProbe(probe([video, audio]))).toEqual({ duration: 10.5, width: 1920, height: 1080, fps: 29.97 });
  });

  test("un video girado por el celular cuenta con las medidas que se ven", () => {
    for (const rotation of [-90, 90, 270]) {
      const media = readProbe(probe([{ ...video, side_data_list: [{}, { rotation }] }, audio]));
      expect([media.width, media.height]).toEqual([1080, 1920]);
    }
    expect(readProbe(probe([{ ...video, side_data_list: [{ rotation: 180 }] }, audio])).width).toBe(1920);
  });

  test.each([
    ["no_video", probe([audio])],
    ["no_video", probe([{ ...video, disposition: { attached_pic: 1 } }, audio])],
    ["no_audio", probe([video])],
    ["too_long", probe([video, audio], "600.5")],
    ["unreadable_file", probe([video, audio], "N/A")],
    ["no_video", {}],
  ])("rechaza con %s", (code, input) => {
    expect(() => readProbe(input)).toThrow(expect.objectContaining({ code }));
  });

  test("acepta exactamente 10 minutos", () => {
    expect(readProbe(probe([video, audio], "600.000")).duration).toBe(600);
  });
});

describe("writeJson", () => {
  test("si la escritura falla, el archivo anterior queda intacto y no sobran temporales", async () => {
    const dir = join(home, "atomico");
    await mkdir(dir);
    const file = join(dir, "edit.json");
    await writeJson(file, { revision: 1 });
    await expect(writeJson(file, { revision: 2n })).rejects.toThrow();
    expect(JSON.parse(await readFile(file, "utf8"))).toEqual({ revision: 1 });
    expect(await readdir(dir)).toEqual(["edit.json"]);
  });

  test("quien lee mientras se escribe siempre ve un archivo completo", async () => {
    const file = join(home, "concurrente.json");
    const payload = (n: number) => ({ n, text: "x".repeat(50_000) });
    await writeJson(file, payload(0));
    let writing = true;
    const writes = (async () => {
      for (let n = 1; n <= 30; n++) await writeJson(file, payload(n));
      writing = false;
    })();
    while (writing) {
      expect(JSON.parse(await readFile(file, "utf8")).text).toHaveLength(50_000);
      await sleep(5);
    }
    await writes;
    expect(JSON.parse(await readFile(file, "utf8")).n).toBe(30);
  });
});

describe("Jobs", () => {
  test("corre un trabajo a la vez y un fallo no detiene la cola", async () => {
    const finish = new Map<string, (error?: Error) => void>();
    const jobs = new Jobs(
      ({ videoId }) =>
        new Promise((resolve, reject) => {
          finish.set(videoId, (error) => (error ? reject(error) : resolve()));
        }),
    );
    const a = jobs.start("a", "export");
    const b = jobs.start("b", "export");
    expect(jobs.start("a", "export")).toBe(a);
    await expect.poll(() => a.status).toBe("running");
    expect(b.status).toBe("queued");
    finish.get("a")?.(Object.assign(new Error("boom")));
    await expect.poll(() => b.status).toBe("running");
    expect(a).toMatchObject({ status: "failed", error: { code: "internal" } });
    finish.get("b")?.();
    await expect.poll(() => b.status).toBe("done");
    expect(b.progress).toBe(1);
    expect(jobs.start("a", "export")).not.toBe(a);
  });
});
