import { useEffect, useState } from "react";
import { SUBTITLE_PRESETS, type SubtitleGroup, type SubtitlePreset, type SubtitleStyle } from "../../shared/api.ts";
import { precise, useT } from "./i18n.ts";
import { NumberField } from "./NumberField.tsx";
import { useDelayed } from "./useDelayed.ts";
import type { VideoState } from "./useVideo.ts";

const POSITIONS = { top: 0.14, middle: 0.5, bottom: 0.78 } as const;

export function SubtitlesPanel({
  state,
  selected,
  onSelect,
}: {
  state: VideoState;
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** Lleva la vista previa a un momento del original. */
}) {
  const t = useT();
  const { edit } = state;
  const { groups, style } = edit.subtitles;
  const group = groups.find((g) => g.id === selected);

  const deleted = edit.subtitles.removed.length > 0;
  const restore = deleted && (
    <button type="button" onClick={() => state.patch({ restoreSubtitles: true })}>
      {t.restoreSubtitles}
    </button>
  );

  if (groups.length === 0)
    return (
      <section className="tab-body" aria-label={t.tabSubtitles}>
        <div className="empty">
          <p>{deleted ? t.subtitlesDeleted : t.noSubtitles}</p>
          <p className="muted">{deleted ? t.subtitlesDeletedHint : t.noSubtitlesHint}</p>
          {restore}
        </div>
      </section>
    );

  const changeGroup = (id: string, changes: Partial<SubtitleGroup> & { text?: string }) =>
    state.patch({ groups: groups.map((g) => (g.id === id ? { ...g, ...changes } : g)) });

  return (
    <section className="tab-body" aria-label={t.tabSubtitles}>
      {restore}
      <Look
        legend={t.allSubtitles}
        name="all"
        value={style}
        onChange={(changes) => state.patch({ subtitleStyle: changes })}
      />
      {group ? (
        <fieldset className="line">
          <legend>{t.thisSubtitle}</legend>
          <LineText
            key={`${group.id}:${group.words.map((w) => w.text).join(" ")}`}
            group={group}
            onCommit={(text) => changeGroup(group.id, { text })}
          />
          <div className="fields">
            <NumberField
              label={t.subtitleStart}
              value={group.start}
              min={0}
              max={edit.source.duration}
              onCommit={(start) => changeGroup(group.id, { start })}
            />
            <NumberField
              label={t.subtitleEnd}
              value={group.end}
              min={0}
              max={edit.source.duration}
              onCommit={(end) => changeGroup(group.id, { end })}
            />
          </div>
          <Look
            legend={t.thisLook}
            name={`line-${group.id}`}
            value={{ ...style, ...group.style }}
            inherit={!group.style?.preset}
            onChange={(changes) => changeGroup(group.id, { style: { ...group.style, ...changes } })}
          />
          <button type="button" onClick={() => changeGroup(group.id, { style: {} })}>
            {t.sameAsAll}
          </button>
          <button
            type="button"
            onClick={() => {
              state.patch({ groups: groups.filter((g) => g.id !== group.id) });
              onSelect(null);
            }}
          >
            {t.removeSubtitle}
          </button>
        </fieldset>
      ) : (
        <p className="muted">{t.pickSubtitle}</p>
      )}
      <ul className="lines" aria-label={t.subtitleList}>
        {groups.map((g) => (
          <li key={g.id}>
            <button
              type="button"
              aria-current={g.id === selected}
              aria-label={t.subtitleBlock(precise(g.start), g.words.map((w) => w.text).join(" "))}
              onClick={() => {
                onSelect(g.id);
              }}
            >
              <span className="muted">{precise(g.start)}</span> {g.words.map((w) => w.text).join(" ")}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function LineText({ group, onCommit }: { group: SubtitleGroup; onCommit: (text: string) => void }) {
  const t = useT();
  const original = group.words.map((w) => w.text).join(" ");
  const [text, setText] = useState(original);
  const delayed = useDelayed((value: string) => value.trim() && value.trim() !== original && onCommit(value.trim()));
  return (
    <label className="field">
      {t.subtitleText}
      <textarea
        rows={2}
        maxLength={300}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          delayed.schedule(e.target.value);
        }}
        onBlur={delayed.flush}
      />
    </label>
  );
}

/** Apariencia y posición: la de todos los subtítulos o la de uno. */
function Look({
  legend,
  name,
  value,
  inherit,
  onChange,
}: {
  legend: string;
  name: string;
  value: SubtitleStyle;
  inherit?: boolean;
  onChange: (changes: Partial<SubtitleStyle>) => void;
}) {
  const t = useT();
  const [y, setY] = useState(value.y);
  useEffect(() => setY(value.y), [value.y]);
  const delayed = useDelayed((v: number) => onChange({ y: v }), 400);
  const choose = (preset: SubtitlePreset) => onChange({ preset });
  return (
    <fieldset className="look">
      <legend>{legend}</legend>
      <div className="presets" role="radiogroup" aria-label={legend}>
        {SUBTITLE_PRESETS.map((preset) => (
          <label key={preset} className="radio">
            <input
              type="radio"
              name={name}
              checked={!inherit && value.preset === preset}
              onChange={() => choose(preset)}
            />
            <span className={`sample sample-${preset}`}>Aa</span>
            {t.subtitleStyles[preset]}
          </label>
        ))}
      </div>
      <fieldset className="row positions">
        <legend className="sr-only">{t.placement}</legend>
        {(Object.keys(POSITIONS) as (keyof typeof POSITIONS)[]).map((where) => (
          <button
            key={where}
            type="button"
            aria-pressed={Math.abs(value.y - POSITIONS[where]) < 0.005}
            onClick={() => {
              setY(POSITIONS[where]);
              onChange({ y: POSITIONS[where] });
            }}
          >
            {t.positionNames[where]}
          </button>
        ))}
      </fieldset>
      <label className="field">
        {t.fineAdjust}
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={y}
          onChange={(e) => {
            setY(Number(e.target.value));
            delayed.schedule(Number(e.target.value));
          }}
          onBlur={delayed.flush}
        />
      </label>
    </fieldset>
  );
}
