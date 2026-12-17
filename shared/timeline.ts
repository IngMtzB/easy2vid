import type { Edit, Range } from "./api.ts";

/** Un tramo que sobrevive a los cortes se ve más corto que esto y se descarta: no se vería ni se oiría. */
export const MIN_KEPT = 0.02;

export interface Kept extends Range {
  /** Dónde empieza este tramo en el video final. */
  at: number;
}

/** Ordena y une rangos que se tocan o se traslapan; los de largo cero desaparecen. */
export function mergeRanges(ranges: Range[]): Range[] {
  const merged: Range[] = [];
  for (const { start, end } of [...ranges].filter((r) => r.end > r.start).sort((a, b) => a.start - b.start)) {
    const last = merged.at(-1);
    if (last && start <= last.end) last.end = Math.max(last.end, end);
    else merged.push({ start, end });
  }
  return merged;
}

/** Los cortes que rigen: el propio y el de su tipo, encendidos. */
export function activeCuts({ cuts, cutTypes }: Pick<Edit, "cuts" | "cutTypes">): Range[] {
  return cuts.filter((c) => c.on && cutTypes[c.type]).map(({ start, end }) => ({ start, end }));
}

/** Lo que queda del original tras los cortes, con su posición en el video final. */
export function keptRanges(duration: number, cuts: Range[]): Kept[] {
  const kept: Kept[] = [];
  let at = 0;
  let from = 0;
  const keep = (start: number, end: number) => {
    start = Math.max(start, 0);
    end = Math.min(end, duration);
    if (end - start < MIN_KEPT) return;
    kept.push({ start, end, at });
    at += end - start;
  };
  for (const cut of mergeRanges(cuts)) {
    keep(from, cut.start);
    from = Math.max(from, cut.end);
  }
  keep(from, duration);
  return kept;
}

export const finalDuration = (kept: Kept[]): number => kept.reduce((total, k) => total + (k.end - k.start), 0);

/** Tiempo del original a tiempo final. Dentro de un corte da el punto donde ese corte se cierra. */
export function sourceToFinal(kept: Kept[], t: number): number {
  let result = 0;
  for (const k of kept) {
    if (t >= k.end) result = k.at + (k.end - k.start);
    else return t > k.start ? k.at + (t - k.start) : k.at;
  }
  return result;
}

/** Tiempo final a tiempo del original. Es la inversa de sourceToFinal sobre lo que se conserva. */
export function finalToSource(kept: Kept[], f: number): number {
  const last = kept.at(-1);
  if (!last) return 0;
  if (f >= last.at + (last.end - last.start)) return last.end;
  const k = kept.findLast((k) => f >= k.at) ?? kept[0] ?? last;
  return k.start + Math.max(0, f - k.at);
}

export const editKept = (edit: Edit): Kept[] => keptRanges(edit.source.duration, activeCuts(edit));
