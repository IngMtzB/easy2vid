import type { CutMethod, Job, JobType } from "../shared/api.ts";
import { AppError } from "./errors.ts";
import { newId } from "./store.ts";

export type Progress = (progress: number, phase?: string | null) => void;
type Run = (job: Job, onProgress: Progress, signal: AbortSignal) => Promise<void>;

/** Cola en memoria: un trabajo pesado a la vez, de cualquier tipo, y los demás esperan su turno. */
export class Jobs {
  readonly #run: Run;
  readonly #jobs = new Map<string, Job>();
  readonly #stop = new AbortController();
  #tail: Promise<void> = Promise.resolve();

  constructor(run: Run) {
    this.#run = run;
  }

  get(id: string): Job {
    const job = this.#jobs.get(id);
    if (!job) throw new AppError("not_found", "Job not found");
    return job;
  }

  /** El último trabajo de cada tipo para un video. */
  latestFor(videoId: string): Job[] {
    const latest = new Map<JobType, Job>();
    for (const job of this.#jobs.values()) if (job.videoId === videoId) latest.set(job.type, job);
    return [...latest.values()];
  }

  /** Pedir otra vez lo que ya está en marcha devuelve el mismo trabajo. */
  start(videoId: string, type: JobType, methods?: CutMethod[]): Job {
    const same = this.latestFor(videoId).find((j) => j.type === type);
    if (
      (same?.status === "queued" || same?.status === "running") &&
      JSON.stringify(same.methods) === JSON.stringify(methods)
    )
      return same;
    const job: Job = {
      id: newId(),
      videoId,
      type,
      status: "queued",
      progress: 0,
      phase: null,
      error: null,
      ...(methods && { methods }),
    };
    this.#jobs.set(job.id, job);
    this.#tail = this.#tail.then(() => this.#work(job));
    return job;
  }

  async #work(job: Job): Promise<void> {
    job.status = "running";
    try {
      await this.#run(
        job,
        (progress, phase) => {
          job.progress = Math.min(1, progress);
          if (phase !== undefined) job.phase = phase;
        },
        this.#stop.signal,
      );
      job.progress = 1;
      job.phase = null;
      job.status = "done";
    } catch (error) {
      if (!(error instanceof AppError) && !this.#stop.signal.aborted) console.error(error);
      const { code, message } = error instanceof AppError ? error : new AppError("internal", String(error));
      job.error = { code, message };
      job.status = "failed";
    }
  }

  async stop(): Promise<void> {
    this.#stop.abort();
    await this.#tail;
  }
}
