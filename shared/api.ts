export type Format = "9:16" | "16:9";

/** edit.json: la única fuente de verdad de cada video. */
export interface Edit {
  version: 1;
  revision: number;
  createdAt: string;
  source: {
    /** Archivo original, dentro de la carpeta del video. Nunca se modifica. */
    file: string;
    /** Nombre con el que se importó. */
    name: string;
    duration: number;
    /** Medidas como se ve el video, con la rotación ya aplicada. */
    width: number;
    height: number;
    fps: number;
  };
  format: Format;
}

export interface Project {
  id: string;
  name: string;
  createdAt: string;
}

export interface ProjectSummary extends Project {
  videoCount: number;
}

export interface Job {
  id: string;
  videoId: string;
  type: "export";
  status: "queued" | "running" | "done" | "failed";
  /** De 0 a 1. */
  progress: number;
  error: ApiError | null;
}

export interface Video {
  id: string;
  edit: Edit;
  job: Job | null;
  exported: boolean;
}

export interface Health {
  ok: boolean;
  tools: Record<"ffmpeg" | "hyperframes", { available: boolean; version: string | null }>;
}

export type ErrorCode =
  | "forbidden_host"
  | "forbidden_origin"
  | "invalid_request"
  | "not_found"
  | "unreadable_file"
  | "no_video"
  | "no_audio"
  | "too_long"
  | "disk_full"
  | "tool_missing"
  | "export_failed"
  | "internal";

export interface ApiError {
  code: ErrorCode;
  message: string;
}
