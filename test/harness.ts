import { createReadStream, readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { type IncomingMessage, type OutgoingHttpHeaders, request } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Readable } from "node:stream";
import { expect } from "vitest";
import { buildApp } from "../server/app.ts";
import type { Provider } from "../server/providers.ts";
import type { Deps } from "../server/run.ts";
import type { Edit, Job, ProviderId } from "../shared/api.ts";

export const FIXTURE = "fixtures/sintetico.mp4";
/** La transcripción real de whisper (small, es) del clip sintético, guardada para no depender de él. */
export const TRANSCRIPT: { text: string; start: number; end: number }[] = JSON.parse(
  readFileSync("fixtures/sintetico.transcript.json", "utf8"),
).map(({ text, start, end }: { text: string; start: number; end: number }) => ({ text, start, end }));
export const TRUTH = JSON.parse(readFileSync("fixtures/sintetico.json", "utf8")) as {
  duration: number;
  segments: { kind: string; start: number; end: number; text: string }[];
};

export const fixedTranscriber: Deps["transcribe"] = async (_file, _language, onProgress) => {
  onProgress(0.5, "transcribing");
  return TRANSCRIPT;
};
export const fixedProvider = (answer: unknown | (() => unknown), id: ProviderId = "claude"): Provider => ({
  id,
  run: async () => (typeof answer === "function" ? (answer as () => unknown)() : answer),
});

type Response = { status: number; headers: IncomingMessage["headers"]; body: Buffer };

export async function startApp(deps?: Partial<Deps>) {
  const home = await mkdtemp(join(tmpdir(), "easy2vid-"));
  const app = await buildApp(home, { deps });
  await app.listen({ host: "127.0.0.1", port: 0 });
  const port = (app.server.address() as AddressInfo).port;

  const call = (method: string, path: string, headers: OutgoingHttpHeaders = {}, body?: string | Readable) =>
    new Promise<Response>((resolve, reject) => {
      const req = request({ host: "127.0.0.1", port, method, path, headers }, async (res) => {
        resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(await res.toArray()) });
      });
      req.on("error", reject);
      if (typeof body === "object") body.pipe(req);
      else req.end(body);
    });
  const json = (r: Response) => JSON.parse(r.body.toString());
  const send = (method: string) => (path: string, body: object) =>
    call(method, path, { "content-type": "application/json" }, JSON.stringify(body));
  const post = send("POST");
  const patch = send("PATCH");

  /** Un proyecto con el clip sintético ya importado. */
  async function video(settings: object = {}) {
    const project = json(await post("/api/projects", { name: "Prueba", ...settings })).id as string;
    const created = await call(
      "POST",
      `/api/projects/${project}/videos?name=clip.mp4`,
      { "content-type": "application/octet-stream" },
      createReadStream(FIXTURE),
    );
    const { id } = json(created) as { id: string };
    const dir = join(home, "projects", project, "videos", id);
    const edit = async () => json(await call("GET", `/api/videos/${id}/edit`)) as Edit;
    const patchEdit = async (changes: object) =>
      patch(`/api/videos/${id}/edit`, { revision: (await edit()).revision, ...changes });
    const job = async (type: string, extra: object = {}): Promise<Job> => {
      const started = json(await post(`/api/videos/${id}/jobs`, { type, ...extra })) as Job;
      let current = started;
      for (let i = 0; i < 600 && (current.status === "queued" || current.status === "running"); i++) {
        await new Promise((r) => setTimeout(r, 25));
        current = json(await call("GET", `/api/jobs/${started.id}`));
      }
      return current;
    };
    return { project, id, dir, edit, patchEdit, job };
  }

  const close = async () => {
    await app.close();
    await rm(home, { recursive: true, force: true, maxRetries: 5 });
  };
  expect(port).toBeGreaterThan(0);
  return { home, call, json, post, patch, video, close };
}
