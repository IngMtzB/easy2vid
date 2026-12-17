import type { Job } from "../shared/api.ts";
import { AppError } from "./errors.ts";
import { newId } from "./store.ts";

type Run = (videoId: string, onProgress: (progress: number) => void, signal: AbortSignal) => Promise<void>;

/** Cola en memoria: un trabajo pesado a la vez, los demás esperan su turno. */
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

  latestFor(videoId: string): Job | null {
    return [...this.#jobs.values()].findLast((job) => job.videoId === videoId) ?? null;
  }

  /** Pedir otra vez lo que ya está en marcha devuelve el mismo trabajo. */
  start(videoId: string): Job {
    const latest = this.latestFor(videoId);
    if (latest?.status === "queued" || latest?.status === "running") return latest;
    const job: Job = { id: newId(), videoId, type: "export", status: "queued", progress: 0, error: null };
    this.#jobs.set(job.id, job);
    this.#tail = this.#tail.then(() => this.#work(job));
    return job;
  }

  async #work(job: Job): Promise<void> {
    job.status = "running";
    try {
      await this.#run(job.videoId, (progress) => (job.progress = progress), this.#stop.signal);
      job.progress = 1;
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
