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
 * El umbral se saca del propio audio: entre el piso de ruido (percentil 10) y el habla (percentil 90),
 * y nunca por encima de la media menos 5 dB. Un celular con media de -30 dB y pausas visibles solo a -35 da -35.
 */
export function pickThreshold(levels: number[]): number {
  const sorted = levels.map((l) => Math.max(l, FLOOR_DB)).sort((a, b) => a - b);
  if (sorted.length === 0) return -40;
  const at = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? FLOOR_DB;
  const [floor, speech] = [at(0.1), at(0.9)];
  const mean = 10 * Math.log10(sorted.reduce((sum, l) => sum + 10 ** (l / 10), 0) / sorted.length);
  return Math.min(floor + 0.3 * (speech - floor), mean - 5);
}

export function parseLevels(stdout: string): number[] {
  return [...stdout.matchAll(/RMS_level=(-?[\d.]+|-inf)/g)].map((m) => (m[1] === "-inf" ? FLOOR_DB : Number(m[1])));
}

export function parseSilences(stderr: string, duration: number): Range[] {
  const found: Range[] = [];
  let start: number | null = null;
  for (const line of stderr.split(/\r?\n/)) {
    const begin = line.match(/silence_start: (-?[\d.]+)/);
    const end = line.match(/silence_end: ([\d.]+)/);
    if (begin) start = Math.max(0, Number(begin[1]));
    else if (end && start !== null) {
      found.push({ start, end: Number(end[1]) });
      start = null;
    }
  }
  if (start !== null && duration > start) found.push({ start, end: duration }); // la pausa llega hasta el final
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
      "aresample=16000,asetnsamples=n=800:p=0,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level:file=-",
      "-f",
      "null",
      "-",
    ],
    signal,
  );
  const threshold = pickThreshold(parseLevels(levelsRun.stdout));
  const { stderr } = await ffmpeg(
    ["-i", file, "-vn", "-af", `silencedetect=noise=${threshold.toFixed(1)}dB:d=${FOUND_MIN}`, "-f", "null", "-"],
    signal,
  );
  return parseSilences(stderr, duration);
}

const seconds = (language: Language, s: number) => s.toLocaleString(language, { maximumFractionDigits: 1 });
const SILENCE_REASON = { es: (s: string) => `Pausa de ${s} s`, en: (s: string) => `Pause of ${s} s` };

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
