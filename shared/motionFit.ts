/**
 * Cuánto mide un texto una vez dibujado, calculado sin navegador para que la composición (que es una cadena) pueda
 * ajustar un motion al cuadro. Las medidas sobreestiman a propósito (letras anchas, tipografías de reserva más
 * anchas que Segoe UI): un motion de más queda un poco más chico de lo necesario, nunca se sale del cuadro.
 */
const NARROW = "iljtfI.,:;'!|()[]- ";
const WIDE = "mwMW@%";
/** Alto de línea de la tipografía normal (la de reserva más alta de las que se usan). */
export const LINE = 1.36;

/** El ancho de un carácter, en em. `black`: la tipografía gruesa de los títulos. */
function em(c: string, black: boolean): number {
  if (c === " ") return black ? 0.4 : 0.3;
  if (WIDE.includes(c)) return black ? 1.2 : 1.15;
  if (NARROW.includes(c)) return black ? 0.45 : 0.36;
  if (/[0-9]/.test(c)) return black ? 0.72 : 0.62;
  const upper = c !== c.toLowerCase();
  return black ? (upper ? 0.9 : 0.78) : upper ? 0.8 : 0.66;
}

export interface Measure {
  black?: boolean;
  /** Espacio entre letras, en em. */
  spacing?: number;
  /** El texto no se parte por letras (no tiene `overflow-wrap`): una palabra más larga que la línea sale de ella y la caja la absorbe. */
  keep?: boolean;
}

export const textWidth = (text: string, size: number, o: Measure = {}): number =>
  [...text].reduce((sum, c) => sum + (em(c, !!o.black) + (o.spacing ?? 0)) * size, 0);

/** Líneas que ocupa un texto en un ancho dado (corte por palabras; una palabra más larga que la línea se parte) y la más ancha. */
export function wrap(text: string, avail: number, size: number, o: Measure = {}): { lines: number; widest: number } {
  const space = textWidth(" ", size, o);
  let lines = 1;
  let cur = 0;
  let widest = 0;
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const w = textWidth(word, size, o);
    if (cur > 0 && cur + space + w <= avail) {
      cur += space + w;
    } else if (w <= avail) {
      if (cur > 0) lines++;
      cur = w;
    } else if (o.keep) {
      if (cur > 0) lines++;
      cur = w;
      widest = Math.max(widest, w);
      continue;
    } else {
      if (cur > 0) lines++;
      lines += Math.ceil(w / avail) - 1;
      cur = w - Math.floor(w / avail) * avail;
      widest = avail;
    }
    widest = Math.max(widest, Math.min(cur, avail));
  }
  return { lines, widest };
}
