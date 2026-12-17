import { useState } from "react";
import { CUT_TYPES, type CutType, type Health, type Project } from "../../shared/api.ts";
import { finalDuration, type Kept, sourceToFinal } from "../../shared/timeline.ts";
import { clock, precise, useT } from "./i18n.ts";
import { JobNote } from "./JobNote.tsx";
import { PROVIDER_NAMES } from "./ProjectSettings.tsx";
import { isActive, type VideoState } from "./useVideo.ts";

export function CutsPanel({
  state,
  kept,
  project,
  health,
  selected,
  onSelect,
  onSeek,
}: {
  state: VideoState;
  kept: Kept[];
  project: Project;
  health: Health | null;
  selected: string | null;
  onSelect: (id: string) => void;
  onSeek: (finalTime: number) => void;
}) {
  const t = useT();
  const { edit, jobs } = state;
  const busy = isActive(jobs.cuts);
  const total = edit.cuts.length;

  return (
    <section className="tab-body" aria-label={t.tabCuts}>
      <p>{t.finalLength(clock(finalDuration(kept)), clock(edit.source.duration))}</p>
      <fieldset className="switches">
        <legend>{t.cutsList}</legend>
        {CUT_TYPES.map((type: CutType) => (
          <label key={type} className="switch">
            <input
              type="checkbox"
              checked={edit.cutTypes[type]}
              onChange={(e) => state.patch({ cutTypes: { [type]: e.target.checked } })}
            />
            {t.cutTypeSwitch(t.cutTypes[type], edit.cuts.filter((c) => c.type === type).length)}
          </label>
        ))}
      </fieldset>
      <div className="fields">
        <NumberField
          label={t.minPause}
          value={edit.silence.minDuration}
          min={0.2}
          max={10}
          onCommit={(minDuration) => state.patch({ silence: { minDuration } })}
        />
        <NumberField
          label={t.margin}
          hint={t.marginHint}
          value={edit.silence.margin}
          min={0}
          max={2}
          onCommit={(margin) => state.patch({ silence: { margin } })}
        />
      </div>
      <div className="row">
        <button type="button" disabled={busy} onClick={() => state.start("cuts", ["silence"])}>
          {t.detectSilences}
        </button>
        <button
          type="button"
          disabled={busy || edit.words.length === 0}
          aria-describedby="agent-hint"
          onClick={() => state.start("cuts", ["agent"])}
        >
          {t.askAgent}
        </button>
      </div>
      <p className="muted" id="agent-hint">
        {t.agentHint(PROVIDER_NAMES[project.provider])}
        {health &&
          !health.tools[project.provider].available &&
          ` ${t.programMissing(PROVIDER_NAMES[project.provider])}`}
      </p>
      <JobNote job={jobs.cuts} />
      {total === 0 ? (
        <div className="empty">
          <p>{t.noCuts}</p>
          <p className="muted">{t.noCutsHint}</p>
        </div>
      ) : (
        <ul className="cuts" aria-label={t.cutsList}>
          {edit.cuts.map((cut) => (
            <li key={cut.id} data-active={cut.on && edit.cutTypes[cut.type]} data-selected={cut.id === selected}>
              <input
                type="checkbox"
                aria-label={t.cutSwitch(t.cutTypes[cut.type], precise(cut.start), precise(cut.end))}
                checked={cut.on}
                onChange={(e) =>
                  state.patch({ cuts: edit.cuts.map((c) => (c.id === cut.id ? { ...c, on: e.target.checked } : c)) })
                }
              />
              <div>
                <span className="badge">{t.cutTypes[cut.type]}</span>
                <button
                  type="button"
                  className="link"
                  aria-label={t.goToCut(precise(cut.start))}
                  onClick={() => {
                    onSelect(cut.id);
                    onSeek(sourceToFinal(kept, cut.start));
                  }}
                >
                  {precise(cut.start)} – {precise(cut.end)}
                </button>
                <p className="muted">{cut.reason}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Un número que se guarda al salir del campo o con Enter, no a cada tecla. */
function NumberField({
  label,
  hint,
  value,
  min,
  max,
  onCommit,
}: {
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  onCommit: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    const n = Number(draft);
    setDraft(null);
    if (draft !== null && Number.isFinite(n) && n >= min && n <= max && n !== value) onCommit(n);
  };
  return (
    <label className="field">
      {label}
      <input
        type="number"
        min={min}
        max={max}
        step={0.05}
        value={draft ?? value}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && commit()}
      />
      {hint && <span className="muted">{hint}</span>}
    </label>
  );
}
