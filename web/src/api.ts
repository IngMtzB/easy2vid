import type { ApiError, Health, Job, ProjectSummary, Video } from "../../shared/api.ts";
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

async function request<T>(path: string, body?: object): Promise<T> {
  const init = body && {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
  const response = await fetch(path, init).catch((cause) => {
    throw new RequestError("network", String(cause));
  });
  if (!response.ok) throw failure(await response.text());
  return response.json();
}

export const api = {
  health: () => request<Health>("/api/health"),
  projects: () => request<ProjectSummary[]>("/api/projects"),
  createProject: (name: string) => request<ProjectSummary>("/api/projects", { name }),
  videos: (project: string) => request<Video[]>(`/api/projects/${project}/videos`),
  startExport: (video: string) => request<Job>(`/api/videos/${video}/jobs`, { type: "export" }),
  job: (id: string) => request<Job>(`/api/jobs/${id}`),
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
