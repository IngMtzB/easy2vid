import { type KeyboardEvent, type PointerEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Cut, Edit } from "../../shared/api.ts";
import { activeCuts, type Kept } from "../../shared/timeline.ts";
import { dropResult, MIN_CUT, moveEdge } from "./cutDrag.ts";
import { clock, precise, useT } from "./i18n.ts";

const STEP = 0.1;
const TICKS = [0.5, 1, 2, 5, 10, 30, 60, 120, 300];
const round = (n: number) => Math.round(n * 1000) / 1000;

interface Props {
  edit: Edit;
  kept: Kept[];
  /** Posición de la reproducción en el reloj del original. */
  sourceTime: number;
  selected: string | null;
  onSelect: (id: string | null) => void;
  onSeek: (sourceTime: number) => void;
  onMove: (id: string, range: { start: number; end: number }) => void;
  selectedGroup: string | null;
  onSelectGroup: (id: string) => void;
  selectedMotion: string | null;
  onSelectMotion: (id: string) => void;
  onAdd: () => void;
  /** Solo los cortes manuales se pueden quitar; los demás se restauran apagándolos. */
  onRemove: (() => void) | null;
}

/** El original de punta a punta: lo que se conserva, lo que se corta y lo restaurado, con las palabras encima. */
export function Timeline({
  edit,
  kept,
  sourceTime,
  selected,
  onSelect,
  selectedGroup,
  onSelectGroup,
  selectedMotion,
  onSelectMotion,
  onSeek,
  onMove,
  onAdd,
  onRemove,
}: Props) {
  const t = useT();
  const { duration } = edit.source;
  const box = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(60);
  const [zoom, setZoom] = useState(1);
  const [draft, setDraft] = useState<{ id: string; start: number; end: number } | null>(null);
  const pps = fit * zoom;

  useLayoutEffect(() => {
    const measure = () => box.current && setFit(Math.max(4, (box.current.clientWidth - 2) / duration));
    measure();
    addEventListener("resize", measure);
    return () => removeEventListener("resize", measure);
  }, [duration]);

  // Con zoom, la reproducción no se sale de la vista.
  useEffect(() => {
    const el = box.current;
    const x = sourceTime * pps;
    if (el && (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - 24)) el.scrollLeft = Math.max(0, x - 80);
  }, [sourceTime, pps]);

  const active = new Set(activeCuts(edit).map((c) => `${c.start}:${c.end}`));
  const live = (cut: Cut) => (draft?.id === cut.id ? { ...cut, ...draft } : cut);
  const step = TICKS.find((s) => s * pps >= 70) ?? 600;
  const ticks = Array.from({ length: Math.floor(duration / step) + 1 }, (_, i) => i * step);

  const seekAt = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    onSeek(Math.min(duration, Math.max(0, (e.clientX - rect.left) / pps)));
  };

  return (
    <section className="timeline" aria-label={t.timeline}>
      <div className="timeline-bar">
        <label>
          {t.zoom}
          <input
            type="range"
            min={1}
            max={Math.max(2, Math.round(300 / fit))}
            step={0.5}
            value={zoom}
            aria-valuetext={`${Math.round(pps)} px/s`}
            onChange={(e) => setZoom(Number(e.target.value))}
          />
        </label>
        <button type="button" onClick={onAdd}>
          {t.addCut}
        </button>
        {onRemove && (
          <button type="button" onClick={onRemove}>
            {t.removeCut}
          </button>
        )}
        <ul className="legend" aria-label={t.legend}>
          <li data-kind="kept">{t.kept}</li>
          <li data-kind="cut">{t.cutLabel}</li>
          <li data-kind="restored">{t.restored}</li>
        </ul>
      </div>
      <p className="muted">{t.timelineHint}</p>
      <div className="timeline-scroll" ref={box}>
        <div className="timeline-track" style={{ width: duration * pps }}>
          <div className="ruler" onPointerDown={seekAt}>
            {ticks.map((s) => (
              <span key={s} style={{ left: s * pps }}>
                {clock(s)}
              </span>
            ))}
          </div>
          <div className="lane ranges" onPointerDown={seekAt}>
            {kept.map((k) => (
              <div
                key={`k${k.start}`}
                className="range kept"
                style={{ left: k.start * pps, width: (k.end - k.start) * pps }}
              />
            ))}
            {edit.cuts.map((c) => {
              const cut = live(c);
              const on = c.on && edit.cutTypes[c.type] && active.has(`${c.start}:${c.end}`);
              return (
                <div
                  key={c.id}
                  className="range cut"
                  data-state={on ? "cut" : "restored"}
                  data-selected={selected === c.id}
                  style={{ left: cut.start * pps, width: Math.max(2, (cut.end - cut.start) * pps) }}
                >
                  <button
                    type="button"
                    className="cut-body"
                    aria-pressed={selected === c.id}
                    aria-label={`${t.cutTypes[c.type]} ${precise(cut.start)} – ${precise(cut.end)}, ${on ? t.cutLabel : t.restored}`}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => onSelect(selected === c.id ? null : c.id)}
                  >
                    <span>{t.cutTypes[c.type]}</span>
                  </button>
                  {selected === c.id && (
                    <>
                      <Handle
                        side="start"
                        cut={cut}
                        pps={pps}
                        duration={duration}
                        setDraft={setDraft}
                        onCommit={onMove}
                      />
                      <Handle
                        side="end"
                        cut={cut}
                        pps={pps}
                        duration={duration}
                        setDraft={setDraft}
                        onCommit={onMove}
                      />
                    </>
                  )}
                </div>
              );
            })}
          </div>
          <div className="lane words" aria-hidden="true">
            {edit.words.map((w) => (
              <button
                key={w.id}
                type="button"
                tabIndex={-1}
                className="chip"
                style={{ left: w.start * pps, width: Math.max(2, (w.end - w.start) * pps - 1) }}
                onClick={() => onSeek(w.start)}
              >
                {(w.end - w.start) * pps > 26 ? w.text : ""}
              </button>
            ))}
          </div>
          <div className="lane subs">
            {edit.subtitles.groups.map((g) => (
              <button
                key={g.id}
                type="button"
                className="sub-block"
                aria-pressed={selectedGroup === g.id}
                aria-label={t.subtitleBlock(precise(g.start), g.words.map((w) => w.text).join(" "))}
                style={{ left: g.start * pps, width: Math.max(4, (g.end - g.start) * pps - 1) }}
                onClick={() => onSelectGroup(g.id)}
              >
                {g.words.map((w) => w.text).join(" ")}
              </button>
            ))}
          </div>
          <div className="lane motions">
            {edit.motions.map((m) => (
              <button
                key={m.id}
                type="button"
                className="motion-block"
                data-off={!m.on || !edit.motionStyle.on}
                aria-pressed={selectedMotion === m.id}
                aria-label={t.motionBlock(precise(m.start), t.motionTypes[m.type])}
                style={{ left: m.start * pps, width: Math.max(4, (m.end - m.start) * pps - 1) }}
                onClick={() => onSelectMotion(m.id)}
              >
                {t.motionTypes[m.type]}
              </button>
            ))}
          </div>
          <div className="playhead" style={{ left: sourceTime * pps }} />
        </div>
      </div>
    </section>
  );
}

function Handle({
  side,
  cut,
  pps,
  duration,
  setDraft,
  onCommit,
}: {
  side: "start" | "end";
  cut: Cut;
  pps: number;
  duration: number;
  setDraft: (d: { id: string; start: number; end: number } | null) => void;
  onCommit: (id: string, range: { start: number; end: number }) => unknown;
}) {
  const t = useT();
  const origin = useRef<{ x: number; value: number; from: { start: number; end: number } } | null>(null);
  const idle = useRef<ReturnType<typeof setTimeout>>(undefined);
  const value = cut[side];
  const [lo, hi] = side === "start" ? [0, cut.end - MIN_CUT] : [cut.start + MIN_CUT, duration];
  const moved = (v: number) => moveEdge(side, cut, v, duration);
  const save = (range: { start: number; end: number }) =>
    Promise.resolve(onCommit(cut.id, range)).finally(() => setDraft(null));
  useEffect(() => () => clearTimeout(idle.current), []);

  const onKey = (e: KeyboardEvent) => {
    const delta = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
    if (!delta) return;
    e.preventDefault();
    const range = moved(value + delta * (e.shiftKey ? 1 : STEP));
    setDraft({ id: cut.id, ...range });
    // Varias flechas seguidas son un solo cambio.
    clearTimeout(idle.current);
    idle.current = setTimeout(() => void save(range), 500);
  };
  const onMove = (e: PointerEvent) => {
    if (origin.current)
      setDraft({
        id: cut.id,
        ...moveEdge(side, origin.current.from, origin.current.value + (e.clientX - origin.current.x) / pps, duration),
      });
  };
  const onUp = (e: PointerEvent) => {
    if (!origin.current) return;
    const { from, value: startValue, x } = origin.current;
    origin.current = null;
    // Contra el rango de antes de arrastrar: `cut` ya trae el borrador.
    const range = dropResult(side, from, startValue, e.clientX - x, pps, duration);
    if (range) void save(range);
    else setDraft(null);
  };

  return (
    <div
      role="slider"
      tabIndex={0}
      className="handle"
      data-side={side}
      aria-label={side === "start" ? t.cutStart : t.cutEnd}
      aria-orientation="horizontal"
      aria-valuemin={round(lo)}
      aria-valuemax={round(hi)}
      aria-valuenow={round(value)}
      aria-valuetext={precise(value)}
      onKeyDown={onKey}
      onPointerDown={(e) => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        origin.current = { x: e.clientX, value, from: { start: cut.start, end: cut.end } };
      }}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={() => {
        origin.current = null;
        setDraft(null);
      }}
    />
  );
}
