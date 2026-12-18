import { type Edit, SUBTITLE_PRESETS, type SubtitleGroup, type SubtitlePreset } from "./api.ts";
import { type Kept, mergeRanges, sourceToFinal } from "./timeline.ts";

/**
 * Whisper da tiempos aproximados y una palabra no se dice dentro de una pausa medida. Una palabra que cae dentro de un
 * corte de silencio (y de ningún otro corte que rija) se queda en los subtítulos; solo las de otros cortes desaparecen.
 */
export function silenceOnly(edit: Edit): (w: { start: number; end: number }) => boolean {
  const others = mergeRanges(edit.cuts.filter((c) => c.on && edit.cutTypes[c.type] && c.type !== "silence"));
  return (w) => !others.some((r) => r.start < w.end && w.start < r.end);
}
/**
 * Lo que cubre una línea: un tramo del reloj del original, hecho con los inicios de palabra. Va desde la mitad entre la
 * palabra anterior y la primera de la línea hasta la mitad entre la última y la siguiente, así que los tramos de líneas
 * vecinas no se solapan aunque whisper solape los tiempos de sus palabras, y una transcripción nueva con tiempos algo
 * distintos cae en el mismo tramo. `starts`: los inicios de todas las palabras del video.
 */
export function coverOf(
  starts: number[],
  first: number,
  last: number,
  duration: number,
): { start: number; end: number } {
  const before = starts.filter((s) => s < first - 1e-6).reduce((a, b) => Math.max(a, b), Number.NEGATIVE_INFINITY);
  const after = starts.filter((s) => s > last + 1e-6).reduce((a, b) => Math.min(a, b), Number.POSITIVE_INFINITY);
  const r = (n: number) => Math.round(n * 1000) / 1000;
  return {
    start: Number.isFinite(before) ? r((before + first) / 2) : 0,
    end: Number.isFinite(after) ? r((last + after) / 2) : r(duration + 1),
  };
}

/**
 * El lugar de cada palabra en el reloj, para saber de qué línea es. Dos palabras con el mismo inicio no se distinguirían
 * (las dos caerían en el tramo de cada línea vecina), así que la segunda se corre 10 ms (y las que le siguen, si hace falta), más que el redondeo de los
 * tramos y que la tolerancia de `covers`. Sirve el orden de la lista: la que va primero queda antes.
 */
export function tieKeys(words: { id: string; start: number }[]): Map<string, number> {
  const keys = new Map<string, number>();
  let last = Number.NEGATIVE_INFINITY;
  // En orden de tiempo (estable: a igual inicio, el orden de la lista). Cada clave sube al menos 10 ms sobre la anterior,
  // así que una palabra corrida nunca choca con la siguiente (1,00 / 1,00 / 1,01 dan 1,00 / 1,01 / 1,02).
  for (const w of [...words].sort((a, b) => a.start - b.start)) {
    last = w.start >= last + 0.01 - 1e-9 ? w.start : last + 0.01;
    keys.set(w.id, last);
  }
  return keys;
}

/** Una palabra es de la línea (o de lo quitado) si su inicio (su lugar, ver tieKeys) cae dentro del tramo. */
export const covers = (span: { start: number; end: number }, w: { start: number }) =>
  w.start >= span.start - 1e-3 && w.start < span.end;

/** Cuánto se ve en pantalla una palabra rescatada de un silencio. */
const RESCUED = 0.12;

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

/** La ventana (video final) y las palabras con que se dibuja una línea; null si no se dibuja nada (todo cortado o muy corta). */
export function lineOf(group: SubtitleGroup, kept: Kept[], free: (w: { start: number; end: number }) => boolean) {
  const at = sourceToFinal(kept, group.start);
  const end = sourceToFinal(kept, group.end);
  const heard = group.words.flatMap((w) => {
    const [from, to] = [sourceToFinal(kept, w.start), sourceToFinal(kept, w.end)];
    if (to - from > 0.001) return [{ text: escapeHtml(w.text), from, to }];
    // Cayó entera en un corte: ya no se dice, salvo que sea de un silencio (queda en el audio más cercano).
    return free(w) ? [{ text: escapeHtml(w.text), from, to: from + RESCUED }] : [];
  });
  // La ventana de una línea editada es la que se puso, más corta o más larga; la automática llega hasta que acaba su
  // última palabra (también la rescatada de un silencio).
  const stop = group.edited ? end : Math.max(end, ...heard.map((w) => w.to));
  const words = litWords(heard, at, stop);
  if (stop - at < MIN_SHOWN || words.length === 0) return null;
  return { at, stop, words };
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
  const free = silenceOnly(edit);
  return groups
    .map((group, n) => {
      const line = lineOf(group, kept, free);
      if (!line) return "";
      const { at, stop, words } = line;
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
        const to =
          next && next.from - w.to <= PAUSE
            ? Math.max(next.from, Math.min(w.to, from + RESCUED))
            : Math.max(w.to, from);
        tiles.push(tile(tiles.length, cursor, from), tile(tiles.length + 1, from, to, k));
        cursor = Math.max(cursor, to);
      });
      tiles.push(tile(tiles.length, cursor, stop));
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

/** Un momento del video final en el que esa línea se ve: un poco después de que aparece, no justo en el borde. */
export function groupMoment(group: { start: number; end: number }, kept: Kept[]): number {
  const [at, end] = [sourceToFinal(kept, group.start), sourceToFinal(kept, group.end)];
  return at + Math.min(0.15, Math.max(0, (end - at) / 2));
}
