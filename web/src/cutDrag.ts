import type { Range } from "../../shared/api.ts";

export const MIN_CUT = 0.05;
const round = (n: number) => Math.round(n * 1000) / 1000;

/** Mueve un borde de un corte sin cruzar el otro ni salirse del video. */
export function moveEdge(side: "start" | "end", from: Range, value: number, duration: number): Range {
  const [lo, hi] = side === "start" ? [0, from.end - MIN_CUT] : [from.start + MIN_CUT, duration];
  const next = round(Math.min(hi, Math.max(lo, value)));
  return side === "start" ? { start: next, end: from.end } : { start: from.start, end: next };
}

/**
 * Lo que se guarda al soltar el ratón: el resultado frente al rango de ANTES de empezar a arrastrar,
 * no frente al que se va dibujando mientras se arrastra, que ya es el nuevo.
 */
export function dropResult(
  side: "start" | "end",
  origin: Range,
  startValue: number,
  dx: number,
  pps: number,
  duration: number,
): Range | null {
  const range = moveEdge(side, origin, startValue + dx / pps, duration);
  return range.start === origin.start && range.end === origin.end ? null : range;
}
