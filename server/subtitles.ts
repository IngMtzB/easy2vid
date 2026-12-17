import type { SubtitleGroup, Word } from "../shared/api.ts";
import { newId } from "./store.ts";

const MAX_WORDS = 5;
const MAX_CHARS = 30;
const round = (n: number) => Math.round(n * 1000) / 1000;

/** Whisper estira una palabra sobre la pausa que le sigue: para resaltarla se limita a lo que dura hablada. */
const spoken = (w: Word) => Math.min(w.end, w.start + Math.max(0.4, 0.08 * w.text.length));

/** Reparte las palabras en líneas cortas que caben en pantalla y cortan donde la frase respira. */
export function groupWords(words: Word[]): SubtitleGroup[] {
  const lines: Word[][] = [];
  for (const word of words) {
    const line = lines.at(-1);
    const last = line?.at(-1);
    const chars = line ? line.reduce((n, w) => n + w.text.length + 1, 0) + word.text.length : 0;
    const full = line && (line.length >= MAX_WORDS || chars > MAX_CHARS);
    const sentenceEnd = last && /[.!?…]["')]*$/.test(last.text);
    const breath = last && /[,;:]$/.test(last.text) && (line?.length ?? 0) >= 3;
    const pause = last && word.start - last.end >= 0.6;
    if (!line || full || sentenceEnd || breath || pause) lines.push([word]);
    else line.push(word);
  }
  return lines.map((line) => {
    const first = line[0] as Word;
    const lastWord = line.at(-1) as Word;
    return {
      id: newId(),
      start: round(first.start),
      end: round(spoken(lastWord)),
      words: line.map((w) => ({ text: w.text, start: round(w.start), end: round(spoken(w)) })),
      edited: false,
    };
  });
}

/** Las líneas que la persona editó se conservan; las nuevas que las traslapan se descartan. */
export function mergeGroups(existing: SubtitleGroup[], fresh: SubtitleGroup[]): SubtitleGroup[] {
  const kept = existing.filter((g) => g.edited);
  const clear = fresh.filter((f) => !kept.some((k) => k.start < f.end && f.start < k.end));
  return [...kept, ...clear].sort((a, b) => a.start - b.start);
}
