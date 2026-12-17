import { OUTPUT_SIZE } from "../../shared/composition.ts";
import { clock, useT } from "./i18n.ts";
import { JobNote } from "./JobNote.tsx";
import { isActive, type VideoState } from "./useVideo.ts";

export function ExportPanel({ videoId, state }: { videoId: string; state: VideoState }) {
  const t = useT();
  const { edit, exported, jobs } = state;
  const { source, format } = edit;
  const job = jobs.export;
  const active = isActive(job);
  const output = OUTPUT_SIZE[format];

  return (
    <section className="tab-body" aria-label={t.export}>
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
      <JobNote job={job} />
      {!active && (
        <>
          {exported && (
            <a
              className="button primary"
              href={`/api/videos/${videoId}/export.mp4`}
              download={`${source.name.replace(/\.[^.]+$/, "")} (easy2vid).mp4`}
            >
              {t.download}
            </a>
          )}
          <button type="button" className={exported ? "" : "primary"} onClick={() => state.start("export")}>
            {exported ? t.exportAgain : t.exportAction}
          </button>
        </>
      )}
      <p className="sr-only" role="status">
        {active ? t.exporting : job?.status === "done" ? t.exportReady : ""}
      </p>
    </section>
  );
}
