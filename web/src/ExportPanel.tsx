import { useEffect, useState } from "react";
import type { Job, Video } from "../../shared/api.ts";
import { OUTPUT_SIZE } from "../../shared/composition.ts";
import { api, errorCode } from "./api.ts";
import { ErrorNote } from "./ErrorNote.tsx";
import { clock, type ErrorKey, useT } from "./i18n.ts";

export function ExportPanel({ video, onJob }: { video: Video; onJob: (job: Job) => void }) {
  const t = useT();
  const [error, setError] = useState<ErrorKey | null>(null);
  const { job, edit, exported } = video;
  const { source, format } = edit;
  const active = job?.status === "queued" || job?.status === "running" ? job : null;
  const output = OUTPUT_SIZE[format];

  // Cada respuesta trae un objeto nuevo, así que el efecto se repite hasta que el trabajo termina.
  useEffect(() => {
    if (!active || error) return;
    const timer = setTimeout(() => {
      api.job(active.id).then(onJob, (e) => setError(errorCode(e)));
    }, 700);
    return () => clearTimeout(timer);
  }, [active, error, onJob]);

  const start = () => {
    setError(null);
    api.startExport(video.id).then(onJob, (e) => setError(errorCode(e)));
  };

  const activity = active?.status === "queued" ? t.exportQueued : t.exporting;
  const percent = Math.round((active?.progress ?? 0) * 100);

  return (
    <aside className="panel">
      <h2>{t.source}</h2>
      <dl>
        <dt>{t.duration}</dt>
        <dd>{clock(source.duration)}</dd>
        <dt>{t.size}</dt>
        <dd>
          {source.width} × {source.height}
        </dd>
        <dt>{t.frameRate}</dt>
        <dd>{source.fps}</dd>
      </dl>
      <h2>{t.export}</h2>
      <dl>
        <dt>{t.exportFormat}</dt>
        <dd>MP4 {format}</dd>
        <dt>{t.size}</dt>
        <dd>
          {output.width} × {output.height}
        </dd>
      </dl>
      {active && !error ? (
        <div className="progress">
          <label htmlFor="export-progress">{activity}</label>
          {active.status === "running" && <span>{percent} %</span>}
          <progress id="export-progress" max={100} value={active.status === "running" ? percent : undefined} />
        </div>
      ) : (
        <>
          {exported && (
            <a
              className="button primary"
              href={`/api/videos/${video.id}/export.mp4`}
              download={`${source.name.replace(/\.[^.]+$/, "")} (easy2vid).mp4`}
            >
              {t.download}
            </a>
          )}
          <button type="button" className={exported ? "" : "primary"} onClick={start}>
            {exported ? t.exportAgain : t.exportAction}
          </button>
        </>
      )}
      <p className="sr-only" role="status">
        {active ? activity : job?.status === "done" ? t.exportReady : ""}
      </p>
      {error ? (
        <ErrorNote code={error} />
      ) : (
        job?.error && <ErrorNote code={job.error.code} detail={job.error.message} />
      )}
    </aside>
  );
}
