import { useId } from "react";
import type { Job } from "../../shared/api.ts";
import { ErrorNote } from "./ErrorNote.tsx";
import { useT } from "./i18n.ts";
import { isActive } from "./useVideo.ts";

/** El avance de un trabajo, o el error con el que terminó. */
export function JobNote({ job }: { job?: Job }) {
  const t = useT();
  const id = useId();
  if (job?.status === "failed" && job.error) return <ErrorNote code={job.error.code} detail={job.error.message} />;
  if (!job || !isActive(job)) return null;
  const label = job.status === "queued" ? t.phases.queued : (t.phases[job.phase ?? ""] ?? t.working);
  const percent = Math.round(job.progress * 100);
  return (
    <div className="progress">
      <label htmlFor={id}>{label}</label>
      {job.status === "running" && <span>{percent} %</span>}
      <progress id={id} max={100} value={job.status === "running" && job.progress > 0 ? percent : undefined} />
    </div>
  );
}
