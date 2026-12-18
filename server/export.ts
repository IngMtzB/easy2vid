import { execFile, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline";
import type { Edit } from "../shared/api.ts";
import { compositionHtml } from "../shared/composition.ts";
import type { Assets } from "../shared/motions.ts";
import { AppError } from "./errors.ts";
import { FFMPEG, FFPROBE, HYPERFRAMES_BIN } from "./media.ts";
import { renameRetrying, writeJson } from "./store.ts";

export const EXPORT_FILE = "export.mp4";
export const EXPORT_INFO = "export.json";

export async function exportVideo(
  home: string,
  dir: string,
  /** La misma lectura de edit.json con la que se calcularon las siluetas. */
  edit: Edit,
  assets: Assets,
  onProgress: (progress: number) => void,
  signal: AbortSignal,
): Promise<void> {
  if (!existsSync(FFMPEG) || !existsSync(FFPROBE)) throw new AppError("tool_missing", "FFmpeg is not available");
  await writeFile(join(dir, "index.html"), compositionHtml(edit, assets));
  const partial = join(dir, "export.partial.mp4");
  // HyperFrames trabaja con los cuadros del video en la carpeta temporal, y si lo detienen los deja ahí.
  const work = join(home, "tmp", "render");
  await mkdir(work, { recursive: true });
  await removePartials(dir); // de un cierre brusco anterior
  try {
    await render(home, work, dir, partial, onProgress, signal);
    await renameRetrying(partial, join(dir, EXPORT_FILE));
    // Para avisar si el MP4 listo es de una versión anterior de la edición.
    await writeJson(join(dir, EXPORT_INFO), { revision: edit.revision });
  } finally {
    await removePartials(dir);
    await rm(work, { recursive: true, force: true, maxRetries: 5 });
  }
}

/** Incluye la carpeta .export.partial.* que HyperFrames deja si lo detienen a la mitad. */
async function removePartials(dir: string): Promise<void> {
  for (const name of await readdir(dir))
    if (name.includes("export.partial")) await rm(join(dir, name), { recursive: true, force: true, maxRetries: 5 });
}

/** 1080p a 12 Mbps se ve igual y pesa un tercio: el valor por defecto llegó a 35 Mbps (99 MB por 22 s). */
const MAX_BITRATE = "12M";

function render(
  home: string,
  work: string,
  dir: string,
  output: string,
  onProgress: (p: number) => void,
  signal: AbortSignal,
) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const child = spawn(
      process.execPath,
      [
        HYPERFRAMES_BIN,
        "render",
        dir,
        "-o",
        output,
        "--no-best-effort",
        "--max-bitrate",
        MAX_BITRATE,
        "--experimental-fast-capture",
      ],
      {
        cwd: dir,
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
        env: {
          ...process.env,
          HYPERFRAMES_NO_TELEMETRY: "1",
          DO_NOT_TRACK: "1",
          HYPERFRAMES_NO_UPDATE_CHECK: "1",
          HYPERFRAMES_FFMPEG_PATH: FFMPEG,
          HYPERFRAMES_FFPROBE_PATH: FFPROBE,
          // Los motions son animaciones CSS; sin esto el render sale de la captura rápida y tarda ~3 veces más (cotejado: PSNR > 38 dB).
          // Supone que la composición no usa blur, drop-shadow, backdrop-filter ni mix-blend-mode, que esa captura sí detectaría
          // (hoy ni los motions ni los subtítulos los usan; lo vigila un test en test/motions.test.ts).
          HF_FAST_CAPTURE_CSSFX: "true",
          TMPDIR: work,
          TEMP: work,
          TMP: work,
          HYPERFRAMES_HISTORY_ROOT: join(home, "hyperframes"),
        },
      },
    );
    const log: string[] = [];
    const onLine = (line: string) => {
      const progress = line.match(/^@hf-progress .*"pct":([\d.]+)/);
      if (progress) onProgress(Number(progress[1]) / 100);
      else if (line.trim() && !line.includes("█") && log.push(line) > 30) log.shift();
    };
    createInterface(child.stdout).on("line", onLine);
    createInterface(child.stderr).on("line", onLine);

    // En Windows matar solo el proceso deja vivos los navegadores que abrió.
    const stop = () =>
      process.platform === "win32"
        ? execFile("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true }, () => {})
        : child.kill();
    signal.addEventListener("abort", stop, { once: true });
    child.on("error", reject);
    child.on("close", (code) => {
      signal.removeEventListener("abort", stop);
      if (code === 0) resolve();
      else reject(new AppError("export_failed", log.join("\n") || `hyperframes exited with code ${code}`));
    });
  });
}
