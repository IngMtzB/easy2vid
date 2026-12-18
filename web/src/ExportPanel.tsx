import { useEffect, useState } from "react";
import type { Format } from "../../shared/api.ts";
import { freeAxis, OUTPUT_SIZE } from "../../shared/composition.ts";
import { clock, useT } from "./i18n.ts";
import { JobNote } from "./JobNote.tsx";
import { useDelayed } from "./useDelayed.ts";
import { isActive, type VideoState } from "./useVideo.ts";

const FORMATS: Format[] = ["9:16", "16:9"];

export function ExportPanel({ videoId, state }: { videoId: string; state: VideoState }) {
  const t = useT();
  const { edit, exported, jobs } = state;
  const { source, format } = edit;
  const job = jobs.export;
  const active = isActive(job);
  const output = OUTPUT_SIZE[format];
  const axis = freeAxis(edit);
  const stale = exported && state.exportedRevision !== null && state.exportedRevision < edit.revision;

  // Se marca al instante; el servidor confirma después.
  const [picked, setPicked] = useState(format);
  useEffect(() => setPicked(format), [format]);
  const [crop, setCrop] = useState(edit.crop);
  useEffect(() => setCrop(edit.crop), [edit.crop]);
  const delayed = useDelayed((value: number) => state.patch({ crop: value }), 400);
  const names = axis ? t.framingValue[axis] : null;
  const named = names ? (crop < 0.34 ? names[0] : crop > 0.66 ? names[2] : names[1]) : "";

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
      <fieldset className="look">
        <legend>{t.formatLegend}</legend>
        <div className="presets">
          {FORMATS.map((f) => (
            <label key={f} className="radio">
              <input
                type="radio"
                name="format"
                checked={picked === f}
                disabled={active}
                onChange={() => {
                  setPicked(f);
                  // Si no se pudo guardar, vuelve al que está guardado.
                  void state.patch({ format: f }).then((saved) => saved || setPicked(format));
                }}
              />
              {t.formatNames[f]}
            </label>
          ))}
        </div>
        <label className="field">
          {t.framing}
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={crop}
            disabled={!axis}
            aria-valuetext={named}
            onChange={(e) => {
              setCrop(Number(e.target.value));
              delayed.schedule(Number(e.target.value));
            }}
            onBlur={delayed.flush}
          />
          <span className="muted">{axis ? t.framingFree[axis] : t.framingNone}</span>
        </label>
      </fieldset>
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
          {stale && <p className="muted">{t.exportStale}</p>}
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
