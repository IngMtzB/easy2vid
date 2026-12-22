import { existsSync } from "node:fs";
import { readFile, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import fastifyStatic from "@fastify/static";
import Fastify, { type FastifyInstance, type FastifyReply } from "fastify";
import type { CutMethod, Edit, EditPatch, ErrorCode, JobType, Language, ProviderId, Video } from "../shared/api.ts";
import { compositionHtml } from "../shared/composition.ts";
import { Edits } from "./edits.ts";
import { AppError } from "./errors.ts";
import { EXPORT_FILE, EXPORT_INFO } from "./export.ts";
import { health } from "./health.ts";
import { IMAGE_ID_PATTERN, imagePath, listImages, saveImage } from "./images.ts";
import { Jobs } from "./jobs.ts";
import { hyperframesMatte, MATTES_DIR, readMattes } from "./matte.ts";
import { importVideo, PLAYER_DIST } from "./media.ts";
import { applyPatch } from "./patch.ts";
import { cliProvider } from "./providers.ts";
import { type Deps, makeRunner } from "./run.ts";
import { ID_PATTERN, readEdit, Store } from "./store.ts";
import { whisperTranscriber } from "./whisper.ts";

const DIST = fileURLToPath(new URL("../dist", import.meta.url));
const RUNTIME = "hyperframe.runtime.iife.js";

// Nada de lo que muestra la app puede cargar recursos de internet.
const CSP =
  "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; " +
  "object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'";

const id = { type: "string", pattern: ID_PATTERN };
const params = (name: string) => ({ params: { type: "object", properties: { [name]: id } } });

const projectSettings = {
  language: { enum: ["es", "en"] },
  provider: { enum: ["claude", "gemini"] },
  glossary: { type: "array", maxItems: 100, items: { type: "string", maxLength: 60 } },
};
const cleanGlossary = (glossary: string[]) => [
  ...new Set(glossary.map((g) => g.trim().replace(/\s+/g, " ")).filter(Boolean)),
];

export async function buildApp(
  home: string,
  { dev = false, deps }: { dev?: boolean; deps?: Partial<Deps> } = {},
): Promise<FastifyInstance> {
  const store = new Store(home);
  const edits = new Edits();
  const jobs = new Jobs(
    makeRunner(home, store, edits, {
      transcribe: whisperTranscriber(home),
      provider: (id) => cliProvider(id),
      matte: hyperframesMatte(home),
      ...deps,
    }),
  );
  const app = Fastify({ forceCloseConnections: true });
  app.addHook("onClose", () => jobs.stop());

  // Otra página abierta en el navegador no debe poder leer ni cambiar nada, ni apuntando su dominio a 127.0.0.1.
  app.addHook("onRequest", async (req, reply) => {
    const own = ["localhost", "127.0.0.1"].map((host) => new URL(`http://${host}:${req.socket.localPort}`));
    if (!own.some((url) => url.host === req.headers.host)) throw new AppError("forbidden_host", "Host not allowed");
    const { origin } = req.headers;
    if (req.method !== "GET" && req.method !== "HEAD" && origin && !own.some((url) => url.origin === origin))
      throw new AppError("forbidden_origin", "Origin not allowed");
    reply.header("X-Content-Type-Options", "nosniff").header("Cross-Origin-Resource-Policy", "same-origin");
    if (!dev) reply.header("Content-Security-Policy", CSP);
  });

  app.setErrorHandler((error: Error & { statusCode?: number }, req, reply) => {
    const status = error.statusCode ?? 500;
    let code: ErrorCode = status < 500 ? "invalid_request" : "internal";
    if (error instanceof AppError) code = error.code;
    else if (status >= 500 && !req.socket.destroyed) console.error(error); // una copia cancelada no es un fallo
    reply.code(status).send({ error: { code, message: error.message } });
  });

  await app.register(fastifyStatic, { root: DIST, serve: !dev && existsSync(DIST) });
  // El video llega como cuerpo crudo y pasa directo al disco.
  app.addContentTypeParser("application/octet-stream", (_req, payload, done) => done(null, payload));

  app.get("/api/health", health);

  app.get("/api/projects", () => store.listProjects());

  type Settings = { language?: Language; provider?: ProviderId; glossary?: string[] };
  app.post<{ Body: { name: string } & Settings }>(
    "/api/projects",
    {
      schema: {
        body: {
          type: "object",
          required: ["name"],
          properties: { name: { type: "string", pattern: "\\S", maxLength: 80 }, ...projectSettings },
        },
      },
    },
    async (req, reply) => {
      const { name, glossary, ...settings } = req.body;
      return reply
        .code(201)
        .send(await store.createProject(name.trim(), { ...settings, glossary: cleanGlossary(glossary ?? []) }));
    },
  );

  app.patch<{ Params: { p: string }; Body: { name?: string } & Settings }>(
    "/api/projects/:p",
    {
      schema: {
        ...params("p"),
        body: {
          type: "object",
          properties: { name: { type: "string", pattern: "\\S", maxLength: 80 }, ...projectSettings },
        },
      },
    },
    async (req) => {
      const { name, glossary, ...settings } = req.body;
      return store.updateProject(req.params.p, {
        ...settings,
        ...(name !== undefined && { name: name.trim() }),
        ...(glossary && { glossary: cleanGlossary(glossary) }),
      });
    },
  );

  const toVideo = async ({ id, dir, edit }: { id: string; dir: string; edit: Video["edit"] }): Promise<Video> => ({
    id,
    edit,
    jobs: jobs.latestFor(id),
    exported: existsSync(join(dir, EXPORT_FILE)),
    exportedRevision: await readFile(join(dir, EXPORT_INFO), "utf8").then(
      (text) => JSON.parse(text).revision as number,
      () => null,
    ),
  });

  app.get<{ Params: { p: string } }>("/api/projects/:p/videos", { schema: params("p") }, async (req) =>
    Promise.all((await store.listVideos(req.params.p)).map(toVideo)),
  );

  app.post<{ Params: { p: string }; Querystring: { name: string }; Body: Readable }>(
    "/api/projects/:p/videos",
    {
      schema: {
        ...params("p"),
        querystring: {
          type: "object",
          required: ["name"],
          properties: { name: { type: "string", minLength: 1, maxLength: 255 } },
        },
      },
    },
    async (req, reply) => {
      await store.listVideos(req.params.p); // 404 antes de recibir el archivo
      const { id, edit } = await importVideo(store, req.params.p, req.query.name, req.body);
      return reply.code(201).send({ id, edit, jobs: [], exported: false, exportedRevision: null } satisfies Video);
    },
  );

  type ByVideo = { Params: { v: string } };
  const byVideo = { schema: params("v") };

  // Cuántos pasos se pueden deshacer, para que la interfaz sepa si ofrecer el botón.
  const withUndo = async (reply: FastifyReply, dir: string, edit: Edit) =>
    reply.header("X-Undo-Depth", await edits.depth(dir)).send(edit);

  app.get<ByVideo>("/api/videos/:v/edit", byVideo, async (req, reply) => {
    const dir = await store.videoDir(req.params.v);
    return withUndo(reply, dir, await readEdit(dir));
  });

  app.patch<ByVideo & { Body: EditPatch }>(
    "/api/videos/:v/edit",
    {
      schema: {
        ...params("v"),
        body: { type: "object", required: ["revision"], properties: { revision: { type: "integer", minimum: 1 } } },
      },
    },
    async (req, reply) => {
      const { dir, project } = await store.locate(req.params.v);
      const { revision, ...patch } = req.body;
      const images = new Set(await listImages(store.projectPath(project.id)));
      const edit = await edits.update(dir, revision, (current) =>
        applyPatch(current, { revision, ...patch }, project.language, images),
      );
      return withUndo(reply, dir, edit);
    },
  );

  app.post<ByVideo>("/api/videos/:v/undo", byVideo, async (req, reply) => {
    const dir = await store.videoDir(req.params.v);
    return withUndo(reply, dir, await edits.undo(dir));
  });

  app.get<ByVideo>("/api/videos/:v/composition/", byVideo, async (req, reply) => {
    const { dir, project } = await store.locate(req.params.v);
    const assets = { mattes: await readMattes(dir), images: await listImages(store.projectPath(project.id)) };
    const html = compositionHtml(await readEdit(dir), assets);
    // Sin el runtime incluido, el reproductor lo bajaría de un CDN.
    const runtime = `<script src="/api/${RUNTIME}"></script>\n</head>`;
    return reply.type("text/html").header("Cache-Control", "no-store").send(html.replace("</head>", runtime));
  });

  app.get<{ Params: { v: string; file: string } }>("/api/videos/:v/composition/:file", byVideo, async (req, reply) => {
    const dir = await store.videoDir(req.params.v);
    const { file } = (await readEdit(dir)).source;
    if (req.params.file !== file) throw new AppError("not_found", "File not found");
    // Sin validadores el navegador no revalida con un 304 sobre una petición de rango: ese 304 dejaba parado el medio
    // del reproductor (8 s "cargando" hasta el límite de tiempo). Siempre recibe su 206.
    return reply
      .sendFile(file, dir, { etag: false, lastModified: false, cacheControl: false })
      .header("Cache-Control", "no-cache");
  });

  // Lo que la composición pide en rutas relativas: las siluetas del video y las imágenes del proyecto.
  const fileParams = {
    schema: {
      params: {
        type: "object",
        properties: { v: id, file: { type: "string", pattern: "^[0-9a-f]{16}\\.(webm|png|jpg|webp)$" } },
      },
    },
  };
  app.get<{ Params: { v: string; file: string } }>(
    "/api/videos/:v/composition/mattes/:file",
    fileParams,
    async (req, reply) => {
      const dir = await store.videoDir(req.params.v);
      return reply
        .sendFile(req.params.file, join(dir, MATTES_DIR), { cacheControl: false })
        .header("Cache-Control", "no-cache");
    },
  );
  app.get<{ Params: { v: string; file: string } }>(
    "/api/videos/:v/composition/images/:file",
    fileParams,
    async (req, reply) => {
      const { project } = await store.locate(req.params.v);
      const file = imagePath(store.projectPath(project.id), req.params.file);
      if (!existsSync(file)) throw new AppError("not_found", "Image not found");
      return reply
        .sendFile(req.params.file, dirname(file), { cacheControl: false })
        .header("Cache-Control", "no-cache");
    },
  );

  // Qué tramos del original tienen silueta lista.
  app.get<ByVideo>("/api/videos/:v/mattes", byVideo, async (req) => readMattes(await store.videoDir(req.params.v)));

  app.get(`/api/${RUNTIME}`, (_req, reply) => reply.sendFile(RUNTIME, PLAYER_DIST));

  app.post<ByVideo & { Body: { type: JobType; methods?: CutMethod[] } }>(
    "/api/videos/:v/jobs",
    {
      schema: {
        ...params("v"),
        body: {
          type: "object",
          required: ["type"],
          properties: {
            type: { enum: ["transcribe", "cuts", "motions", "matte", "export"] },
            methods: { type: "array", minItems: 1, uniqueItems: true, items: { enum: ["silence", "agent"] } },
          },
        },
      },
    },
    async (req, reply) => {
      await store.videoDir(req.params.v);
      const { type, methods } = req.body;
      return reply
        .code(202)
        .send(jobs.start(req.params.v, type, type === "cuts" ? (methods ?? ["silence", "agent"]) : undefined));
    },
  );

  app.get<ByVideo>("/api/videos/:v/export.mp4", byVideo, async (req, reply) => {
    const dir = await store.videoDir(req.params.v);
    if (!existsSync(join(dir, EXPORT_FILE))) throw new AppError("not_found", "The video has not been exported");
    return reply.sendFile(EXPORT_FILE, dir);
  });

  // Las imágenes son del proyecto: cualquier video suyo puede usarlas.
  app.get<{ Params: { p: string } }>("/api/projects/:p/images", { schema: params("p") }, async (req) =>
    (await listImages(store.projectPath(req.params.p))).map((id) => ({ id })),
  );
  app.post<{ Params: { p: string }; Body: Readable }>(
    "/api/projects/:p/images",
    { schema: params("p") },
    async (req, reply) => reply.code(201).send({ id: await saveImage(store.projectPath(req.params.p), req.body) }),
  );
  const imageParams = {
    schema: { params: { type: "object", properties: { p: id, i: { type: "string", pattern: IMAGE_ID_PATTERN } } } },
  };
  app.get<{ Params: { p: string; i: string } }>("/api/projects/:p/images/:i", imageParams, async (req, reply) => {
    const file = imagePath(store.projectPath(req.params.p), req.params.i);
    if (!existsSync(file)) throw new AppError("not_found", "Image not found");
    return reply.sendFile(req.params.i, dirname(file));
  });
  app.delete<{ Params: { p: string; i: string } }>("/api/projects/:p/images/:i", imageParams, async (req, reply) => {
    const file = imagePath(store.projectPath(req.params.p), req.params.i);
    if (!existsSync(file)) throw new AppError("not_found", "Image not found");
    await rm(file, { force: true, maxRetries: 5 });
    return reply.code(204).send();
  });

  app.get<{ Params: { j: string } }>("/api/jobs/:j", { schema: params("j") }, async (req) => jobs.get(req.params.j));

  const notFound = () => new AppError("not_found", "Not found");
  if (dev) {
    const { createServer } = await import("vite");
    const vite = await createServer({ server: { middlewareMode: true, hmr: { server: app.server } } });
    app.addHook("onClose", () => vite.close());
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith("/api/")) throw notFound();
      reply.hijack();
      vite.middlewares(req.raw, reply.raw);
    });
  } else {
    app.setNotFoundHandler(() => {
      throw notFound();
    });
  }
  return app;
}
