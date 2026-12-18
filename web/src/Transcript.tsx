import type { Edit } from "../../shared/api.ts";
import { type Kept, sourceToFinal } from "../../shared/timeline.ts";
import { clock, useT } from "./i18n.ts";
import { JobNote } from "./JobNote.tsx";
import { isActive, type VideoState } from "./useVideo.ts";

/** Las palabras del video. Pulsar una lleva el video a ella. */
export function Transcript({
  state,
  kept,
  sourceTime,
  onSeek,
}: {
  state: VideoState;
  kept: Kept[];
  sourceTime: number;
  onSeek: (finalTime: number) => void;
}) {
  const t = useT();
  const { words } = state.edit;
  const busy = isActive(state.jobs.transcribe);
  const current = words.find((w) => sourceTime >= w.start && sourceTime < w.end)?.id;
  const cutOut = (w: Edit["words"][number]) => sourceToFinal(kept, w.end) === sourceToFinal(kept, w.start);

  return (
    <section className="tab-body" aria-label={t.transcript}>
      {words.length === 0 ? (
        <div className="empty">
          <p>{t.noTranscript}</p>
          <p className="muted">{t.noTranscriptHint}</p>
        </div>
      ) : (
        <>
          <p className="muted">{t.wordCount(words.length)}</p>
          <p className="words">
            {words.map((w) => (
              <button
                key={w.id}
                type="button"
                className="word"
                aria-current={w.id === current}
                data-cut={cutOut(w)}
                title={clock(w.start)}
                onClick={() => onSeek(sourceToFinal(kept, w.start))}
              >
                {w.text}
              </button>
            ))}
          </p>
        </>
      )}
      <JobNote job={state.jobs.transcribe} />
      <button type="button" disabled={busy} onClick={() => state.start("transcribe")}>
        {words.length ? t.transcribeAgain : t.transcribe}
      </button>
    </section>
  );
}
