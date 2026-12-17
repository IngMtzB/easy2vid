import type { Cut, CutType } from "../shared/api.ts";

/**
 * Una detección nueva reemplaza solo los cortes de los tipos que detecta y que la persona no tocó.
 * Lo que tocó, y todo lo manual, se queda; lo nuevo que lo traslapa se descarta.
 */
export function mergeDetected(existing: Cut[], fresh: Cut[], types: CutType[]): Cut[] {
  const kept = existing.filter((c) => c.type === "manual" || !types.includes(c.type) || c.edited);
  const clear = fresh.filter((f) => !kept.some((k) => k.type === f.type && k.start < f.end && f.start < k.end));
  return [...kept, ...clear].sort((a, b) => a.start - b.start);
}
