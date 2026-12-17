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
  const player = useRef<HyperframesPlayer>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [time, setTime] = useState(0);
  const resume = useRef(0);
  const duration = useMemo(() => finalDuration(editKept(edit)), [edit]);
  const { fps } = edit.source;

  const seek = (to: number) => {
    setTime(to);
    onTime(to);
    player.current?.seek(to, { keepPlaying: true });
  };
  useImperativeHandle(handle, () => ({ seek }));

  // Cada revisión es otra composición: se recarga y vuelve al mismo momento.
  useEffect(() => {
    resume.current = time;
    setState("loading");
  }, [edit.revision]); // eslint-disable-line -- solo cuando cambia la revisión

  const onReady = () => {
    setState("ready");
    if (resume.current > 0) player.current?.seek(Math.min(resume.current, duration), { keepPlaying: false });
    // Con un códec que no conoce (ProRes, a veces HEVC) el navegador no da error: suena, pero sin imagen.
    const media = player.current?.iframeElement.contentDocument?.querySelector("video");
    const check = () => {
      if (media?.error || (media && media.readyState >= media.HAVE_METADATA && !media.videoWidth)) setState("failed");
    };
    check();
    media?.addEventListener("loadedmetadata", check);
    media?.addEventListener("error", check);
  };
  const toggleMuted = () => {
    if (player.current) player.current.muted = !muted;
    setMuted(!muted);
  };

  return (
    <section className="stage" aria-label={t.preview}>
      <div className="screen">
        <hyperframes-player
          ref={player}
          src={`/api/videos/${videoId}/composition/?r=${edit.revision}`}
          onready={onReady}
          onplay={() => setPlaying(true)}
          onpause={() => setPlaying(false)}
          onended={() => setPlaying(false)}
          onerror={() => setState("failed")}
          ontimeupdate={(e) => {
            setTime(e.detail.currentTime);
            onTime(e.detail.currentTime);
          }}
        />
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
          onClick={() => (playing ? player.current?.pause() : player.current?.play())}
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
