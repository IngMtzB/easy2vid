import { execFile } from "node:child_process";
import { createWriteStream, readFileSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, extname, join } from "node:path";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import ffprobeStatic from "@derhuerst/ffprobe-static";
import ffmpegStatic from "ffmpeg-static";
import type { Edit, Health } from "../shared/api.ts";
import { AppError } from "./errors.ts";
import { newEdit } from "./model.ts";
import { newId, type Store, writeJson } from "./store.ts";

const run = promisify(execFile);
const require = createRequire(import.meta.url);

// Los dos paquetes devuelven null si no hay binario para esta plataforma.
export const FFMPEG = String(ffmpegStatic);
export const FFPROBE = String(ffprobeStatic);
export const HYPERFRAMES_BIN = require
  .resolve("hyperframes/package.json")
  .replace(/package\.json$/, "bin/hyperframes.mjs");
export const PLAYER_DIST = dirname(require.resolve("@hyperframes/player"));

export const MAX_SECONDS = 600;

export async function health(): Promise<
  Pick<Health, "ok"> & { tools: Pick<Health["tools"], "ffmpeg" | "hyperframes"> }
> {
  const version = async (bin: string) => {
    try {
      return (await run(bin, ["-version"], { windowsHide: true })).stdout.match(/version (\S+)/)?.[1] ?? "?";
    } catch {
      return null;
    }
  };
  const [ffmpeg, ffprobe] = await Promise.all([version(FFMPEG), version(FFPROBE)]);
  const hyperframes: string = JSON.parse(readFileSync(require.resolve("hyperframes/package.json"), "utf8")).version;
  const ready = ffmpeg !== null && ffprobe !== null;
  return {
    ok: ready,
    tools: {
      ffmpeg: { available: ready, version: ffmpeg },
      hyperframes: { available: true, version: hyperframes },
    },
  };
}

export interface Probe {
  format?: { duration?: string };
  streams?: {
    codec_type?: string;
    width?: number;
    height?: number;
    avg_frame_rate?: string;
    disposition?: { attached_pic?: number };
    side_data_list?: { rotation?: number }[];
  }[];
}

/** Decide si un archivo se puede importar y saca de él lo que guarda edit.json. */
export function readProbe({
  format,
  streams = [],
}: Probe): Pick<Edit["source"], "duration" | "width" | "height" | "fps"> {
  // La portada de un MP3 también aparece como flujo de video.
  const video = streams.find((s) => s.codec_type === "video" && !s.disposition?.attached_pic);
  if (!video?.width || !video.height) throw new AppError("no_video", "The file has no video track");
  if (!streams.some((s) => s.codec_type === "audio")) throw new AppError("no_audio", "The file has no audio track");
  const duration = Number(format?.duration);
  if (!(duration > 0)) throw new AppError("unreadable_file", "The file does not declare its duration");
  if (duration > MAX_SECONDS) throw new AppError("too_long", `The video is longer than ${MAX_SECONDS / 60} minutes`);
  // Los celulares graban acostado y anotan el giro aparte.
  const rotation = video.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? 0;
  const sideways = Math.abs(rotation) % 180 === 90;
  const [n = 0, d = 0] = (video.avg_frame_rate ?? "").split("/").map(Number);
  return {
    duration,
    width: sideways ? video.height : video.width,
    height: sideways ? video.width : video.height,
    fps: n && d ? Math.round((n / d) * 1000) / 1000 : 30,
  };
}

async function probe(file: string): Promise<Probe> {
  const args = ["-v", "error", "-protocol_whitelist", "file", "-of", "json", "-show_format", "-show_streams", file];
  try {
    return JSON.parse((await run(FFPROBE, args, { windowsHide: true, timeout: 60_000, maxBuffer: 1 << 26 })).stdout);
  } catch (error) {
    const { code, message } = error as NodeJS.ErrnoException;
    if (code === "ENOENT") throw new AppError("tool_missing", "ffprobe is not available");
    throw new AppError("unreadable_file", message);
  }
}

/** Guarda el archivo, lo revisa y solo entonces aparece en el proyecto. Si algo falla no queda rastro. */
export async function importVideo(store: Store, projectId: string, name: string, body: Readable) {
  const id = newId();
  const dir = join(store.tmp, id);
  const extension = extname(name).toLowerCase();
  const file = `original${/^\.[a-z0-9]{1,5}$/.test(extension) ? extension : ""}`;
  await mkdir(dir, { recursive: true });
  try {
    await pipeline(body, createWriteStream(join(dir, file)));
    const media = readProbe(await probe(join(dir, file)));
    const edit = newEdit({ file, name, ...media }, media.width > media.height ? "16:9" : "9:16");
    await writeJson(join(dir, "edit.json"), edit);
    await store.addVideo(projectId, id, dir);
    return { id, edit };
  } catch (error) {
    await rm(dir, { recursive: true, force: true, maxRetries: 5 });
    if ((error as NodeJS.ErrnoException).code === "ENOSPC") throw new AppError("disk_full", "The disk is full");
    throw error;
  }
}
