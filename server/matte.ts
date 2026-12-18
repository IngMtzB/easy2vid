import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import type { Edit, Matte, Range } from "../shared/api.ts";
import { missingStretches, neededStretches } from "../shared/motions.ts";
import { AppError } from "./errors.ts";
import { FFMPEG, FFPROBE, HYPERFRAMES_BIN } from "./media.ts";
import { newId, writeJson } from "./store.ts";

const run = promisify(execFile);

export const MATTES_DIR = "mattes";
const INDEX = join(MATTES_DIR, "index.json");

/** Corta un tramo del original y le calcula la silueta. Es lo único que las pruebas sustituyen. */
export type MatteMaker = (source: string, range: Range, output: string, signal: AbortSignal) => Promise<void>;

/** Las siluetas listas de un video, las que su archivo aún existe. */
export async function readMattes(dir: string): Promise<Matte[]> {
  try {
    const list: Matte[] = JSON.parse(await readFile(join(dir, INDEX), "utf8"));
    return list.filter((m) => existsSync(join(dir, MATTES_DIR, m.file)));
  } catch {
    return [];
  }
}

/**
 * Calcula las siluetas que falten y las deja en la carpeta del video, fuera de edit.json y de su historial. Una ya
 * calculada que cubre el tramo se reutiliza. Devuelve cuántas calculó.
 */
export async function ensureMattes(
  dir: string,
  edit: Edit,
  make: MatteMaker,
  signal: AbortSignal,
  onProgress: (done: number, total: number) => void = () => {},
): Promise<number> {
  const have = await readMattes(dir);
  const todo = missingStretches(neededStretches(edit), have, edit.source.duration);
  for (const [i, range] of todo.entries()) {
    signal.throwIfAborted();
    onProgress(i, todo.length);
    const file = `${newId()}.webm`;
    await mkdir(join(dir, MATTES_DIR), { recursive: true });
    await make(join(dir, edit.source.file), range, join(dir, MATTES_DIR, file), signal);
    have.push({ ...range, file });
    await writeJson(join(dir, INDEX), have);
  }
  onProgress(todo.length, todo.length);
  return todo.length;
}

/** El modelo local de HyperFrames (u2net_human_seg, en CPU): corta el tramo con FFmpeg y le saca la silueta. */
export const hyperframesMatte =
  (home: string): MatteMaker =>
  async (source, { start, end }, output, signal) => {
    const work = join(home, "tmp", `matte-${newId()}`);
    await mkdir(work, { recursive: true });
    const clip = join(work, "clip.mp4");
    const env = {
      ...process.env,
      HYPERFRAMES_NO_TELEMETRY: "1",
      DO_NOT_TRACK: "1",
      HYPERFRAMES_NO_UPDATE_CHECK: "1",
      HYPERFRAMES_FFMPEG_PATH: FFMPEG,
      HYPERFRAMES_FFPROBE_PATH: FFPROBE,
      TMPDIR: work,
      TEMP: work,
      TMP: work,
    };
    const seconds = end - start;
    try {
      await run(
        FFMPEG,
        [
          "-y",
          "-v",
          "error",
          "-ss",
          String(start),
          "-t",
          String(seconds),
          "-i",
          source,
          "-an",
          "-c:v",
          "libx264",
          "-preset",
          "veryfast",
          "-crf",
          "18",
          "-pix_fmt",
          "yuv420p",
          clip,
        ],
        { windowsHide: true, signal, timeout: 120_000 },
      );
      // Unos 0,2 s de CPU por cada cuadro a 720p, y la primera vez baja el modelo.
      await run(process.execPath, [HYPERFRAMES_BIN, "remove-background", clip, "-o", output], {
        windowsHide: true,
        signal,
        env,
        cwd: work,
        timeout: 15 * 60_000 + seconds * 20_000,
        maxBuffer: 1 << 24,
      });
      if (!existsSync(output)) throw new Error("no output");
    } catch (error) {
      if (signal.aborted) throw error;
      const detail = String((error as { stderr?: string }).stderr ?? (error as Error).message).slice(-500);
      throw new AppError("matte_failed", detail);
    } finally {
      await rm(work, { recursive: true, force: true, maxRetries: 5 });
    }
  };
