import { type Edit, SUBTITLE_PRESETS, type SubtitlePreset } from "./api.ts";
import { type Kept, sourceToFinal } from "./timeline.ts";

const ENTITIES: Record<string, string> = { "&": "&amp;", '"': "&quot;", "'": "&#39;", "<": "&lt;", ">": "&gt;" };
/** Todo texto de la persona o de la transcripción pasa por aquí antes de llegar al HTML. */
export const escapeHtml = (value: string): string => value.replace(/[&"'<>]/g, (c) => ENTITIES[c] ?? c);

const sec = (n: number) => String(Math.round(n * 10000) / 10000);
const MIN_SHOWN = 0.05;
/** Un hueco entre palabras más largo que esto es una pausa de verdad: ahí la palabra se apaga. */
export const PAUSE = 0.35;

type Lit = { text: string; from: number; to: number };

/**
 * Las palabras de una línea en su ventana, en el tiempo final. Los tiempos guardados no se tocan: si la persona
 * mueve el inicio más allá de las palabras, la línea se sigue viendo (con las palabras repartidas) y al volver atrás
 * todo queda como estaba.
 */
export function litWords(words: Lit[], at: number, end: number): Lit[] {
  const clamped = words.map((w) => ({
    ...w,
    from: Math.min(Math.max(w.from, at), end),
    to: Math.min(Math.max(w.to, at), end),
  }));
  if (clamped.some((w) => w.to - w.from > 0.001)) return clamped;
  const step = (end - at) / clamped.length;
  return clamped.map((w, i) => ({ ...w, from: at + step * i, to: at + step * (i + 1) }));
}

/**
 * Las líneas en el tiempo final. La posición sale de los cortes que rigen ahora, nunca se guarda:
 * restaurar un corte mueve las líneas junto con el audio al que pertenecen.
 *
 * Cada línea es una sucesión de piezas que no se solapan: una por palabra con esa palabra encendida (hasta que empieza
 * la siguiente, salvo en una pausa) y una simple para los huecos. Así nunca hay dos copias una sobre otra (letras
 * fantasma) ni animaciones CSS, que triplicaban el tiempo del render.
 */
export function subtitlesHtml(edit: Edit, kept: Kept[]): string {
  const { groups, style } = edit.subtitles;
  return groups
    .map((group, n) => {
      const at = sourceToFinal(kept, group.start);
      const end = sourceToFinal(kept, group.end);
      const words = litWords(
        group.words
          .map((w) => ({
            text: escapeHtml(w.text),
            from: sourceToFinal(kept, w.start),
            to: sourceToFinal(kept, w.end),
          }))
          .filter((w) => w.to - w.from > 0.001), // una palabra que cayó entera en un corte ya no se dice
        at,
        end,
      );
      if (end - at < MIN_SHOWN || words.length === 0) return "";
      const look = { ...style, ...group.style };
      const preset: SubtitlePreset = SUBTITLE_PRESETS.includes(look.preset) ? look.preset : "clean";
      const y = Math.min(1, Math.max(0, Number(look.y) || 0));
      const tile = (j: number, from: number, to: number, on = -1) => {
        if (to - from < 0.001) return "";
        const line = words.map((w, i) => `<span${i === on ? ' class="on"' : ""}>${w.text}</span>`).join(" ");
        return `<div id="s${n}t${j}" class="clip sub sub-${preset}" data-start="${sec(from)}" data-duration="${sec(to - from)}" data-track-index="2" style="top:${sec(y * 100)}%"><p>${line}</p></div>`;
      };
      const tiles: string[] = [];
      let cursor = at;
      words.forEach((w, k) => {
        const next = words[k + 1];
        const from = Math.max(w.from, cursor);
        const to = next && next.from - w.to <= PAUSE ? Math.max(next.from, from) : Math.max(w.to, from);
        tiles.push(tile(tiles.length, cursor, from), tile(tiles.length + 1, from, to, k));
        cursor = to;
      });
      tiles.push(tile(tiles.length, cursor, end));
      return tiles.filter(Boolean).join("\n");
    })
    .filter(Boolean)
    .join("\n");
}

/** CSS de las tres apariencias. Sin animaciones: el cuadro de cualquier segundo sale de data-start y data-duration. */
export function subtitlesCss(width: number, height: number): string {
  const size = Math.round(Math.min(width, height) * 0.058);
  return `
.sub { position: absolute; left: 5%; right: 5%; transform: translateY(-50%); text-align: center; pointer-events: none; font-family: "Segoe UI", "Helvetica Neue", Arial, sans-serif; font-size: ${size}px; line-height: 1.25; }
.sub p { margin: 0; }
.sub-clean { font-weight: 800; color: #fff; -webkit-text-stroke: ${Math.max(2, Math.round(size * 0.07))}px #000; paint-order: stroke fill; text-shadow: 0 2px ${Math.round(size * 0.25)}px rgba(0,0,0,.85); }
.sub-clean span.on { color: #ffe14d; }
.sub-box { font-weight: 700; color: #fff; }
.sub-box p { display: inline-block; padding: ${Math.round(size * 0.22)}px ${Math.round(size * 0.4)}px; background: rgba(10,10,12,.78); border-radius: ${Math.round(size * 0.3)}px; }
.sub-box span { padding: 0 ${Math.round(size * 0.12)}px; border-radius: ${Math.round(size * 0.14)}px; }
.sub-box span.on { color: #0c1f16; background: #74c69d; }
.sub-pop { font-size: ${Math.round(size * 1.2)}px; font-weight: 900; text-transform: uppercase; letter-spacing: .01em; color: #fff; -webkit-text-stroke: ${Math.round(size * 0.22)}px #000; paint-order: stroke fill; }
.sub-pop span.on { color: #39ff88; }
`;
}
