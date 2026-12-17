import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { Cut, Edit, Language, Range } from "../shared/api.ts";
import { AppError } from "./errors.ts";
import { FFMPEG } from "./media.ts";
import { newId } from "./store.ts";

const run = promisify(execFile);
/** Se miden siempre las pausas desde aquí; el mínimo que se corta (edit.silence.minDuration) filtra después. */
export const FOUND_MIN = 0.2;
const FLOOR_DB = -90;

/**
 * El umbral se saca del propio audio: el corte de Otsu entre los dos grupos de niveles (pausa y habla) en un
 * histograma de 1 dB, y nunca por encima de la media menos 5 dB. Con ruido de fondo que sube y baja (viento) el
 * percentil 10 caía demasiado bajo y no encontraba las pausas; Otsu se coloca donde de verdad se separan los grupos.
 */
export function pickThreshold(levels: number[]): number {
  if (levels.length === 0) return -40;
  const values = levels.map((l) => Math.min(0, Math.max(l, FLOOR_DB))); // por encima de 0 dB (recortes) no cabe en el histograma
  const bins = new Array<number>(FLOOR_DB * -1 + 1).fill(0);
  for (const l of values)
    bins[Math.min(bins.length - 1, Math.round(-l))] = (bins[Math.min(bins.length - 1, Math.round(-l))] ?? 0) + 1;
  // bins[i] cuenta el nivel -i dB; se recorre de más bajo a más alto.
  const ordered = [...bins].reverse(); // índice j = nivel (j - 90) dB
  const total = values.length;
  const sum = ordered.reduce((s, n, j) => s + n * (j - 90), 0);
  let [below, weight, best, at] = [0, 0, -1, -40];
  for (let j = 0; j < ordered.length - 1; j++) {
    const n = ordered[j] ?? 0;
    below += n;
    weight += n * (j - 90);
    if (below === 0 || below === total) continue;
    const [m1, m2] = [weight / below, (sum - weight) / (total - below)];
    const between = below * (total - below) * (m1 - m2) ** 2;
    if (between > best) [best, at] = [between, j - 90 + 0.5];
  }
  const mean = 10 * Math.log10(values.reduce((s, l) => s + 10 ** (l / 10), 0) / total);
  // A mitad de camino entre el ruido de las pausas y el corte: las colas suaves de una palabra no cuentan como pausa.
  const quiet = values.filter((l) => l < at);
  const floor = quiet.reduce((s, l) => s + l, 0) / (quiet.length || 1);
  return Math.min(floor + 0.5 * (at - floor), mean - 5);
}

export function parseLevels(stdout: string): number[] {
  return [...stdout.matchAll(/RMS_level=(-?[\d.]+|-inf)/g)].map((m) => (m[1] === "-inf" ? FLOOR_DB : Number(m[1])));
}

export const FRAME = 0.01; // lo que dura cada nivel medido (160 muestras a 16 kHz)
/** Un tramo ruidoso así de corto, a menos de este margen sobre el umbral, es ruido de fondo y no parte del habla. */
const BLIP_FRAMES = 10;
const BLIP_DB = 8;

/**
 * Pausas a partir de los niveles medidos: tramos bajo el umbral. El ruido de fondo sube y baja alrededor del umbral,
 * así que un salto de hasta 0,1 s que no llega a +8 dB no parte la pausa (silencedetect sí la partía).
 */
export function silencesFromLevels(levels: number[], threshold: number, duration: number): Range[] {
  const quiet = levels.map((l) => l < threshold);
  for (let i = 0; i < quiet.length; ) {
    if (quiet[i]) {
      i++;
      continue;
    }
    let j = i;
    while (j < quiet.length && !quiet[j]) j++;
    const bump = levels.slice(i, j).every((l) => l < threshold + BLIP_DB);
    if (i > 0 && j < quiet.length && j - i <= BLIP_FRAMES && bump) for (let k = i; k < j; k++) quiet[k] = true;
    i = j;
  }
  const found: Range[] = [];
  for (let i = 0; i < quiet.length; ) {
    if (!quiet[i]) {
      i++;
      continue;
    }
    let j = i;
    while (j < quiet.length && quiet[j]) j++;
    const [start, end] = [i * FRAME, Math.min(duration, j * FRAME)];
    if (end - start >= FOUND_MIN - 1e-6)
      found.push({ start: Math.round(start * 1e4) / 1e4, end: Math.round(end * 1e4) / 1e4 });
    i = j;
  }
  return found;
}

async function ffmpeg(args: string[], signal: AbortSignal) {
  try {
    return await run(FFMPEG, ["-nostats", "-hide_banner", ...args], { windowsHide: true, signal, maxBuffer: 1 << 26 });
  } catch (error) {
    if (signal.aborted) throw signal.reason;
    throw new AppError("tool_missing", `ffmpeg failed: ${(error as Error).message.slice(0, 400)}`);
  }
}

/** Pausas medidas en el audio y no en los huecos entre palabras: whisper estira las palabras sobre las pausas. */
export async function detectSilences(file: string, duration: number, signal: AbortSignal): Promise<Range[]> {
  const levelsRun = await ffmpeg(
    [
      "-i",
      file,
      "-vn",
      "-af",
      "aresample=16000,asetnsamples=n=160:p=0,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level:file=-",
      "-f",
      "null",
      "-",
    ],
    signal,
  );
  const levels = parseLevels(levelsRun.stdout);
  return silencesFromLevels(levels, pickThreshold(levels), duration);
}

const seconds = (language: Language, s: number) => s.toLocaleString(language, { maximumFractionDigits: 1 });
const SILENCE_REASON = { es: (s: string) => `Pausa de ${s} s`, en: (s: string) => `Pause of ${s} s` };

/** El motivo de un corte de silencio, con lo que dura la pausa (o el corte, si la persona lo movió). */
export const silenceReason = (language: Language, length: number) =>
  SILENCE_REASON[language](seconds(language, length));

/** Los cortes de silencio que salen de las pausas medidas: solo las largas, y dejando el margen a cada lado. */
export function silenceCuts({ found, minDuration, margin }: Edit["silence"], language: Language): Cut[] {
  return (found ?? [])
    .filter((r) => r.end - r.start >= minDuration - 1e-6)
    .map((r) => ({
      start: Math.round((r.start + margin) * 1000) / 1000,
      end: Math.round((r.end - margin) * 1000) / 1000,
      pause: r.end - r.start,
    }))
    .filter((r) => r.end - r.start >= 0.05)
    .map(({ start, end, pause }) => ({
      id: newId(),
      type: "silence",
      start,
      end,
      reason: SILENCE_REASON[language](seconds(language, pause)),
      on: true,
      edited: false,
    }));
}
