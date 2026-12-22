import { createHash } from "node:crypto";
import type { Edit, Range, SubtitleGroup, Word } from "../shared/api.ts";
import { coverOf, covers, silenceOnly, tieKeys } from "../shared/subtitles.ts";
import { activeCuts, editKept, type Kept, mergeRanges, sourceToFinal } from "../shared/timeline.ts";
import { newId } from "./store.ts";

const MAX_WORDS = 5;
const MAX_CHARS = 30;
const round = (n: number) => Math.round(n * 1000) / 1000;

/** Whisper estira una palabra sobre la pausa que le sigue: para resaltarla se limita a lo que dura hablada. */
const spoken = (w: Word) => Math.min(w.end, w.start + Math.max(0.4, 0.08 * w.text.length));

/** Palabras que no deben quedar al final de una línea: abren la frase que sigue. */
const DANGLING = new Set(
  `el la los las un una unos unas de del al a en con por para sin sobre y e o u ni que se me te le les lo su sus mi tu como pero si
  the an of to in on at and or but that with for from by is`.split(/\s+/),
);
const dangles = (text: string) =>
  DANGLING.has(text.toLowerCase().replace(/^[^\p{L}]+|[^\p{L}\p{N}]+$/gu, "")) && !/[,;:.!?…]$/.test(text);

/** Un hueco entre palabras, ya en el video final, que corta la línea. */
const PAUSE_BREAK = 0.45;
/** Una línea se queda al menos esto en pantalla (y algo más si es larga), dentro de su tramo. */
const MIN_SHOWN = 0.8;
const PER_CHAR = 0.05;

const sentenceEnd = (w: Word) => /[.!?…]["')]*$/.test(w.text);
const size = (line: Word[]) => line.reduce((n, w) => n + w.text.length + 1, 0) - 1;
const fits = (line: Word[]) => line.length <= MAX_WORDS && size(line) <= MAX_CHARS;

interface Line {
  words: Word[];
  /** Cómo se llega a esta línea desde la anterior: un corte o pausa de verdad, o solo por medida. */
  hard: boolean;
}

/**
 * Reparte las palabras en líneas cortas, sobre lo que queda tras los cortes (kept): corta en los cortes y en las pausas,
 * no deja una palabra colgada al final ("se", "que", "y") ni una línea suelta de una palabra si puede unirse,
 * y deja cada línea en pantalla el tiempo de leerla sin pasar de su tramo ni de lo que viene después (avoid).
 */
export function groupWords(
  words: Word[],
  kept?: Kept[],
  avoid: Range[] = [],
  free: Set<string> = new Set(),
  /** El lugar de todas las palabras del video (para lo que cubre cada línea); por defecto, el de estas. */
  keys: Map<string, number> = tieKeys(words),
  duration = Number.POSITIVE_INFINITY,
): SubtitleGroup[] {
  const starts = [...keys.values()];
  const map = kept ?? [{ start: 0, end: Number.POSITIVE_INFINITY, at: 0 }];
  const lines: Line[] = [];
  for (const [i, word] of words.entries()) {
    const prev = words[i - 1];
    const line = lines.at(-1);
    if (!prev || !line) {
      lines.push({ words: [word], hard: true });
      continue;
    }
    const gap = word.start - spoken(prev);
    const seen = sourceToFinal(map, word.start) - sourceToFinal(map, spoken(prev));
    // Una palabra rescatada de un silencio no parte la línea: ahí no hay corte para quien habla.
    const hard =
      (gap - seen > 0.01 && !free.has(word.id) && !free.has(prev.id)) || seen >= PAUSE_BREAK || sentenceEnd(prev);
    const soft = !fits([...line.words, word]) || (/[,;:]$/.test(prev.text) && line.words.length >= 3);
    if (hard || soft) lines.push({ words: [word], hard });
    else line.words.push(word);
  }
  for (let k = lines.length - 2; k >= 0; k--) {
    const [line, next] = [lines[k] as Line, lines[k + 1] as Line];
    // De atrás hacia adelante, para que una palabra pasada no deje la siguiente línea llena. Se pasa la palabra colgada a la línea siguiente si no hay un corte ni una pausa entre las dos.
    while (
      !next.hard &&
      line.words.length > 1 &&
      dangles((line.words.at(-1) as Word).text) &&
      fits([line.words.at(-1) as Word, ...next.words])
    )
      next.words.unshift(line.words.pop() as Word);
  }
  for (let k = lines.length - 1; k > 0; k--) {
    const [prev, line] = [lines[k - 1] as Line, lines[k] as Line];
    // Una sola palabra suelta se une a la anterior (o a la siguiente) si no hay corte ni pausa de por medio.
    if (line.words.length === 1 && !line.hard && fits([...prev.words, ...line.words])) {
      prev.words.push(...line.words);
      lines.splice(k, 1);
    }
  }
  for (let k = 0; k < lines.length - 1; k++) {
    const [line, next] = [lines[k] as Line, lines[k + 1] as Line];
    // Lo mismo hacia adelante: tras un corte, una palabra sola abre la línea que sigue.
    if (line.words.length === 1 && !next.hard && fits([...line.words, ...next.words])) {
      next.words.unshift(...line.words);
      next.hard = line.hard;
      lines.splice(k--, 1);
    }
  }
  const fresh = lines.filter((l) => l.words.length > 0);
  return fresh.map(({ words: line }, k) => {
    const [first, last] = [line[0] as Word, line.at(-1) as Word];
    const lastEnd = spoken(last);
    const range = map.find((r) => lastEnd <= r.end + 1e-6 && lastEnd >= r.start - 1e-6);
    const nextStart = fresh[k + 1]?.words[0]?.start ?? Number.POSITIVE_INFINITY;
    const wall = Math.min(
      range?.end ?? lastEnd,
      Math.max(nextStart, lastEnd),
      ...avoid.filter((r) => r.start >= lastEnd - 1e-6).map((r) => r.start),
    );
    const wanted = first.start + Math.max(MIN_SHOWN, PER_CHAR * size(line));
    return {
      id: createHash("sha1").update(first.id).digest("hex").slice(0, 16), // el mismo de una vez a otra

      cover: coverOf(starts, keys.get(first.id) ?? first.start, keys.get(last.id) ?? last.start, duration),
      start: round(first.start),
      end: Math.min(
        round(Math.max(lastEnd, Math.min(wanted, wall))),
        Math.floor((range?.end ?? Number.POSITIVE_INFINITY) * 1000) / 1000,
      ), // sin pasar del video por el redondeo
      words: line.map((w) => ({ text: w.text, start: round(w.start), end: round(spoken(w)) })),
      edited: false,
    };
  });
}

const overlap = (w: Range, ranges: Range[]) =>
  ranges.reduce((n, r) => n + Math.max(0, Math.min(w.end, r.end) - Math.max(w.start, r.start)), 0);
/** Una palabra que queda casi toda dentro de los cortes ya no se dice. */
const isCut = (w: Word, cuts: Range[]) => overlap(w, cuts) >= 0.5 * (w.end - w.start);

/**
 * Vuelve a repartir las líneas que la persona no tocó, sobre lo que queda tras los cortes que rigen. Las editadas no se
 * tocan, ni las palabras que cubren, ni las que la persona quitó (subtitles.removed, por tiempo: sobrevive a una
 * transcripción nueva, que cambia los ids).
 */
export function regroup(after: Edit): Edit {
  const cuts = mergeRanges(activeCuts(after));
  const edited = after.subtitles.groups.filter((g) => g.edited);
  const { removed } = after.subtitles;
  const free = silenceOnly(after);
  const rescued = new Set(after.words.filter((w) => isCut(w, cuts) && free(w)).map((w) => w.id));
  const keys = tieKeys(after.words);
  const at = (w: Word) => ({ start: keys.get(w.id) ?? w.start });
  const usable = after.words.filter(
    (w) =>
      (!isCut(w, cuts) || rescued.has(w.id)) &&
      !removed.some((r) => covers(r, at(w))) &&
      !edited.some((g) => covers(g.cover, at(w))),
  );
  const fresh = groupWords(usable, editKept(after), edited, rescued, keys, after.source.duration).map((g) => ({
    ...g,
    id: edited.some((e) => e.id === g.id) ? newId() : g.id,
  }));
  return {
    ...after,
    subtitles: { ...after.subtitles, groups: [...edited, ...fresh].sort((a, b) => a.start - b.start) },
  };
}
