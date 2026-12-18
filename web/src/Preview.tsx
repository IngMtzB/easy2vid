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
        onpainted: () => void;
        "assets-loading-ui": "none";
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

const SETTLE = 300;
/** Lo que se espera a que cargue un cambio antes de avisar que la vista previa quedó atrás. */
const PATIENCE = 8000;

export function Preview({
  videoId,
  edit,
  version,
  onTime,
  handle,
}: {
  videoId: string;
  edit: Edit;
  /** Cambia con cada revisión de edit.json y cada silueta nueva: lo que hace falta volver a cargar. */
  version: number;
  onTime: (finalTime: number) => void;
  handle: Ref<PreviewHandle>;
}) {
  const t = useT();
  // Dos reproductores: el que se ve y el que carga la revisión nueva sin que se note. Cuando el nuevo está listo
  // y en el mismo instante, se cambia (sin pantalla de carga ni parpadeo).
  const players = useRef(new Map<number, HyperframesPlayer>());
  const [shown, setShown] = useState(version);
  // La revisión que carga detrás. Abre en el 0 y se mueve al momento actual cuando ya está lista: así su primer tramo
  // termina de cargar y el reproductor no se queda 8 s esperando un medio que dejó de pedir.
  const [pending, setPending] = useState<number | null>(null);
  const [stale, setStale] = useState(false);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [time, setTime] = useState(0);
  const live = useRef({ shown, time, playing, duration: 0, revision: version });
  const duration = useMemo(() => finalDuration(editKept(edit)), [edit]);
  live.current = { shown, time, playing, duration, revision: version };
  const { fps } = edit.source;
  const active = () => players.current.get(live.current.shown);

  const seek = (to: number) => {
    setTime(to);
    onTime(to);
    active()?.seek(to, { keepPlaying: true });
  };
  useImperativeHandle(handle, () => ({ seek }));

  const load = () => {
    setStale(false);
    swapping.current = null; // un reintento carga esa revisión de nuevo
    if (live.current.revision !== live.current.shown) setPending(live.current.revision);
  };
  // Varias ediciones seguidas: solo importa la última; la que cargaba se descarta.
  useEffect(load, [version]);

  /** El cuadro de ese instante ya se puede ver: los medios que lo cubren tienen datos y no están buscando. */
  const showsFrame = (player: HyperframesPlayer, at: number) => {
    const media = [...(player.iframeElement.contentDocument?.querySelectorAll<HTMLMediaElement>("video, audio") ?? [])];
    return media
      .filter((m) => Number(m.dataset.start) <= at && at < Number(m.dataset.start) + Number(m.dataset.duration))
      .every((m) => m.readyState >= m.HAVE_CURRENT_DATA && !m.seeking);
  };

  // El nuevo se muestra cuando puede enseñar el cuadro de ahora; hasta entonces el viejo se ve y sigue, si sonaba.
  const until = async (ok: () => boolean, ms: number) => {
    const since = Date.now();
    while (!ok() && Date.now() - since < ms) await new Promise((r) => setTimeout(r, 30));
    return ok();
  };
  const swapping = useRef<number | null>(null);
  const swap = async (revision: number) => {
    const next = players.current.get(revision);
    // El reproductor avisa "pintado" más de una vez: un solo cambio por revisión.
    if (!next || swapping.current === revision || live.current.shown === revision) return;
    swapping.current = revision;
    next.muted = muted;
    const target = () => Math.min(live.current.time + (live.current.playing ? 0.15 : 0), live.current.duration);
    const stillMine = () => live.current.revision === revision && players.current.get(revision) === next;
    // Un momento antes de moverlo: justo después de pintar, el reproductor vuelve a esperar sus medios y, si ya se movió
    // del 0, se queda ~8 s esperando el primero (que el navegador descargó al irse). Con esta pausa no lo repite.
    await new Promise((r) => setTimeout(r, SETTLE));
    if (!stillMine()) return;
    next.seek(target(), { keepPlaying: false });
    if (!(await until(() => showsFrame(next, target()), 4000))) return stillMine() ? failStandby(revision) : undefined;
    if (!stillMine()) return; // llegó otra edición
    const old = players.current.get(live.current.shown);
    if (live.current.playing) {
      // Sigue sonando el viejo hasta que el nuevo suena: el corte es el tiempo de arrancar, no el de cargar.
      next.seek(target(), { keepPlaying: false });
      await until(() => showsFrame(next, target()), 1000);
      try {
        await next.play();
      } catch {
        // el navegador no lo dejó: el botón dirá la verdad (en pausa) más abajo
      }
      await until(() => !next.paused, 1500);
      if (!stillMine()) return;
      if (old) old.muted = true;
    }
    live.current.shown = revision; // desde aquí, lo que diga el viejo ya no cuenta
    old?.pause();
    setPlaying(!next.paused);
    setShown(revision);
    setPending(null);
    setStale(false);
  };
  /** El nuevo no cargó: el viejo se queda, y se dice que ya no es lo último. */
  const failStandby = (revision: number) => {
    if (live.current.revision !== revision) return;
    swapping.current = null;
    setPending(null);
    setStale(true);
  };

  // Si la nueva no llega a poder mostrarse, no se espera para siempre: el viejo se queda y se avisa. El reloj corre desde
  // que se empieza a esperar, no se reinicia con cada cambio nuevo, y queda holgado dentro de los 10 s.
  const waiting = pending !== null;
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => failStandby(live.current.revision), PATIENCE);
    return () => clearTimeout(timer);
  }, [waiting]);

  const onPainted = (revision: number) => {
    if (revision !== live.current.shown) return void swap(revision);
    setState((s) => (s === "failed" ? s : "ready"));
  };
  const onReady = (revision: number) => {
    if (revision !== live.current.shown) return;
    const player = players.current.get(revision);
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
                  if (el) {
                    players.current.set(revision, el);
                  } else players.current.delete(revision);
                }}
                className={revision === shown ? undefined : "standby"}
                src={`/api/videos/${videoId}/composition/?r=${revision}`}
                assets-loading-ui="none"
                onready={() => onReady(revision)}
                onpainted={() => onPainted(revision)}
                onplay={() => mine() && setPlaying(true)}
                onpause={() => mine() && setPlaying(false)}
                onended={() => mine() && setPlaying(false)}
                onerror={() => (mine() ? setState("failed") : failStandby(revision))}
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
        {stale && (
          <p className="screen-stale muted" role="status">
            {t.previewStale}{" "}
            <button type="button" onClick={load}>
              {t.retry}
            </button>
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
