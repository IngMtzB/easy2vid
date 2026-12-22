import type {
  ApiError,
  CutMethod,
  Edit,
  EditPatch,
  Health,
  Job,
  JobType,
  Matte,
  Project,
  ProjectImage,
  ProjectSummary,
  Video,
} from "../../shared/api.ts";
import type { ErrorKey } from "./i18n.ts";

export class RequestError extends Error {
  readonly code: ErrorKey;
  constructor(code: ErrorKey, message: string) {
    super(message);
    this.code = code;
  }
}

export const errorCode = (error: unknown): ErrorKey => (error instanceof RequestError ? error.code : "internal");

function failure(body: string): RequestError {
  try {
    const { error }: { error: ApiError } = JSON.parse(body);
    return new RequestError(error.code, error.message);
  } catch {
    return new RequestError("network", body);
  }
}

async function send(path: string, method: string, body?: object): Promise<Response> {
  // Sin cuerpo no se manda tipo de contenido: Fastify rechaza un JSON vacío (un DELETE daba 400).
  const init: RequestInit | undefined =
    body === undefined
      ? method === "GET"
        ? undefined
        : { method }
      : { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
  const response = await fetch(path, init).catch((cause) => {
    throw new RequestError("network", String(cause));
  });
  if (!response.ok) throw failure(await response.text());
  return response;
}

const request = async <T>(path: string, body?: object, method = body ? "POST" : "GET"): Promise<T> =>
  (await send(path, method, body)).json();

export interface EditState {
  edit: Edit;
  /** Cuántos pasos se pueden deshacer. */
  undoDepth: number;
}
async function editState(response: Promise<Response>): Promise<EditState> {
  const r = await response;
  return { edit: await r.json(), undoDepth: Number(r.headers.get("X-Undo-Depth")) || 0 };
}

export const api = {
  health: () => request<Health>("/api/health"),
  projects: () => request<ProjectSummary[]>("/api/projects"),
  createProject: (name: string, settings: Partial<Pick<Project, "language">> = {}) =>
    request<ProjectSummary>("/api/projects", { name, ...settings }),
  updateProject: (id: string, changes: Partial<Omit<Project, "id" | "createdAt">>) =>
    request<Project>(`/api/projects/${id}`, changes, "PATCH"),
  videos: (project: string) => request<Video[]>(`/api/projects/${project}/videos`),
  edit: (video: string) => editState(send(`/api/videos/${video}/edit`, "GET")),
  patchEdit: (video: string, patch: EditPatch) => editState(send(`/api/videos/${video}/edit`, "PATCH", patch)),
  undo: (video: string) => editState(send(`/api/videos/${video}/undo`, "POST", {})),
  startJob: (video: string, type: JobType, methods?: CutMethod[]) =>
    request<Job>(`/api/videos/${video}/jobs`, { type, ...(methods && { methods }) }),
  job: (id: string) => request<Job>(`/api/jobs/${id}`),
  mattes: (video: string) => request<Matte[]>(`/api/videos/${video}/mattes`),
  images: (project: string) => request<ProjectImage[]>(`/api/projects/${project}/images`),
  uploadImage: async (project: string, file: File): Promise<ProjectImage> => {
    const response = await fetch(`/api/projects/${project}/images`, {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: file,
    }).catch((cause) => {
      throw new RequestError("network", String(cause));
    });
    if (!response.ok) throw failure(await response.text());
    return response.json();
  },
  deleteImage: (project: string, id: string) => send(`/api/projects/${project}/images/${id}`, "DELETE").then(() => {}),
};

/** XMLHttpRequest y no fetch: fetch no informa cuánto se ha enviado. */
export function uploadVideo(project: string, file: File, onProgress: (sent: number) => void, signal: AbortSignal) {
  return new Promise<Video>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/projects/${project}/videos?name=${encodeURIComponent(file.name)}`);
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.upload.onprogress = (e) => onProgress(e.total ? e.loaded / e.total : 0);
    xhr.onload = () => (xhr.status === 201 ? resolve(JSON.parse(xhr.responseText)) : reject(failure(xhr.responseText)));
    xhr.onerror = () => reject(new RequestError("network", "upload failed"));
    xhr.onabort = () => reject(signal.reason);
    signal.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send(file);
  });
}
