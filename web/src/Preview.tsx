import "@hyperframes/player";
import type { HyperframesPlayer } from "@hyperframes/player";
import { type DetailedHTMLProps, type Ref, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import type { Edit } from "../../shared/api.ts";
import { editKept, finalDuration } from "../../shared/timeline.ts";
import { clock, useT } from "./i18n.ts";

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "hyperframes-player": DetailedHTMLProps<HTMLAttributes<HyperframesPlayer>, HyperframesPlayer> & {
        src: string;
        onready: () => void;
        onplay: () => void;
        onpause: () => void;
        onended: () => void;
        onerror: () => void;
        ontimeupdate: (event: CustomEvent<{ currentTime: number }>) => void;
      };
    }
  }
}

export interface PreviewHandle {
  /** Tiempo del video final, no del original. */
  seek(finalTime: number): void;
}

export function Preview({
  videoId,
  edit,
  onTime,
  handle,
}: {
  videoId: string;
  edit: Edit;
  onTime: (finalTime: number) => void;
  handle: Ref<PreviewHandle>;
}) {
  const t = useT();
  // Dos reproductores: el que se ve y el que carga la revisión nueva sin que se note. Cuando el nuevo está listo
  // y en el mismo instante, se cambia (sin pantalla de carga ni parpadeo).
  const players = useRef(new Map<number, HyperframesPlayer>());
  const [shown, setShown] = useState(edit.revision);
  const [pending, setPending] = useState<number | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [time, setTime] = useState(0);
  const live = useRef({ shown, time, playing, duration: 0 });
  const duration = useMemo(() => finalDuration(editKept(edit)), [edit]);
  live.current = { shown, time, playing, duration };
  const { fps } = edit.source;
  const active = () => players.current.get(live.current.shown);

  const seek = (to: number) => {
    setTime(to);
    onTime(to);
    active()?.seek(to, { keepPlaying: true });
  };
  useImperativeHandle(handle, () => ({ seek }));

  useEffect(() => {
    if (edit.revision !== live.current.shown) setPending(edit.revision);
  }, [edit.revision]);

  const swap = (revision: number) => {
    const next = players.current.get(revision);
    const now = live.current;
    if (!next) return;
    next.muted = muted;
    next.seek(Math.min(now.time, now.duration), { keepPlaying: false });
    // El tiempo de decodificar el cuadro; después se cambia de uno a otro y se sigue como iba.
    setTimeout(() => {
      if (live.current.playing) {
        next.seek(Math.min(live.current.time, live.current.duration), { keepPlaying: false });
        next.play();
      }
      players.current.get(live.current.shown)?.pause();
      setShown(revision);
      setPending((p) => (p === revision ? null : p));
    }, 120);
  };

  const onReady = (revision: number) => {
    const player = players.current.get(revision);
    if (revision !== live.current.shown) return swap(revision);
    setState("ready");
    // Con un códec que no conoce (ProRes, a veces HEVC) el navegador no da error: suena, pero sin imagen.
    const media = player?.iframeElement.contentDocument?.querySelector("video");
    const check = () => {
      if (media?.error || (media && media.readyState >= media.HAVE_METADATA && !media.videoWidth)) setState("failed");
    };
    check();
    media?.addEventListener("loadedmetadata", check);
    media?.addEventListener("error", check);
  };
  const toggleMuted = () => {
    for (const p of players.current.values()) p.muted = !muted;
    setMuted(!muted);
  };

  return (
    <section className="stage" aria-label={t.preview}>
      <div className="screen">
        {[...new Set([shown, pending])]
          .filter((r): r is number => r !== null)
          .map((revision) => {
            const mine = () => revision === live.current.shown;
            return (
              <hyperframes-player
                key={revision}
                ref={(el: HyperframesPlayer | null) => {
                  if (el) players.current.set(revision, el);
                  else players.current.delete(revision);
                }}
                className={revision === shown ? undefined : "standby"}
                src={`/api/videos/${videoId}/composition/?r=${revision}`}
                onready={() => onReady(revision)}
                onplay={() => mine() && setPlaying(true)}
                onpause={() => mine() && setPlaying(false)}
                onended={() => mine() && setPlaying(false)}
                onerror={() => mine() && setState("failed")}
                ontimeupdate={(e) => {
                  if (!mine()) return;
                  setTime(e.detail.currentTime);
                  onTime(e.detail.currentTime);
                }}
              />
            );
          })}
        {state === "loading" && (
          <p className="screen-note muted" role="status">
            {t.loading}
          </p>
        )}
        {state === "failed" && (
          <div className="screen-note" role="alert">
            <p>{t.previewFailed}</p>
            <p className="muted">{t.previewFailedHint}</p>
          </div>
        )}
      </div>
      <div className="transport">
        <button
          type="button"
          disabled={state !== "ready"}
          onClick={() => (playing ? active()?.pause() : active()?.play())}
        >
          {playing ? t.pause : t.play}
        </button>
        <input
          type="range"
          min={0}
          max={duration}
          step={1 / fps}
          value={Math.min(time, duration)}
          disabled={state !== "ready"}
          aria-label={t.position}
          aria-valuetext={t.positionOf(clock(time), clock(duration))}
          onChange={(e) => seek(Number(e.target.value))}
        />
        <output>
          {clock(time)} / {clock(duration)}
        </output>
        <button type="button" disabled={state !== "ready"} onClick={toggleMuted}>
          {muted ? t.unmute : t.mute}
        </button>
      </div>
    </section>
  );
}
