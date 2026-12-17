import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { promisify } from "node:util";
import type { Language, Word } from "../shared/api.ts";
import { AppError } from "./errors.ts";
import { FFMPEG, FFPROBE, HYPERFRAMES_BIN } from "./media.ts";
import { findProgram, killTree } from "./program.ts";
import { renameRetrying } from "./store.ts";

const run = promisify(execFile);

/** En Windows HyperFrames no puede compilar whisper: se baja el programa ya compilado y se verifica. */
export const WHISPER_WIN = {
  version: "b5907",
  url: "https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-x64.zip",
  sha256: "ecca07b277d943e9b9f4712856a144b857271a6b333104e511e1988e80db582b",
};
const canDownload = () => process.platform === "win32" && process.arch === "x64";
const toolDir = (home: string) => join(home, "tools", `whisper-${WHISPER_WIN.version}`);
const toolExe = (home: string) => join(toolDir(home), "Release", "whisper-cli.exe");

export type Transcriber = (
  file: string,
  language: Language,
  onProgress: (progress: number, phase: string) => void,
  signal: AbortSignal,
) => Promise<Omit<Word, "id">[]>;

export function whisperAvailable(): boolean {
  const env = process.env.HYPERFRAMES_WHISPER_PATH;
  return Boolean((env && existsSync(env)) || canDownload() || findProgram("whisper-cli"));
}

async function download(home: string, onProgress: (p: number) => void, signal: AbortSignal): Promise<string> {
  const exe = toolExe(home);
  if (existsSync(exe)) return exe;
  const work = join(home, "tmp", "whisper");
  await rm(work, { recursive: true, force: true });
  await mkdir(work, { recursive: true });
  try {
    const response = await fetch(WHISPER_WIN.url, { signal });
    if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
    const total = Number(response.headers.get("content-length")) || 0;
    const chunks: Buffer[] = [];
    let received = 0;
    for await (const chunk of response.body) {
      chunks.push(Buffer.from(chunk));
      received += chunk.length;
      if (total) onProgress(received / total);
    }
    const zip = Buffer.concat(chunks);
    if (createHash("sha256").update(zip).digest("hex") !== WHISPER_WIN.sha256)
      throw new Error("the download does not match the expected SHA-256");
    await writeFile(join(work, "whisper.zip"), zip);
    // El tar de Git Bash no abre zips: se usa el que trae Windows.
    const tar = join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe");
    await mkdir(join(work, "out"));
    await run(tar, ["-xf", join(work, "whisper.zip"), "-C", join(work, "out")], { windowsHide: true });
    await mkdir(join(home, "tools"), { recursive: true });
    await rm(toolDir(home), { recursive: true, force: true });
    await renameRetrying(join(work, "out"), toolDir(home));
    return exe;
  } catch (error) {
    if (signal.aborted) throw signal.reason;
    throw new AppError("whisper_unavailable", `Could not download whisper: ${(error as Error).message}`);
  } finally {
    await rm(work, { recursive: true, force: true, maxRetries: 5 });
  }
}

/** Pide a HyperFrames la transcripción por palabra y devuelve las palabras sin ids. */
export function whisperTranscriber(home: string): Transcriber {
  return async (file, language, onProgress, signal) => {
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      HYPERFRAMES_NO_TELEMETRY: "1",
      DO_NOT_TRACK: "1",
      HYPERFRAMES_NO_UPDATE_CHECK: "1",
      HYPERFRAMES_FFMPEG_PATH: FFMPEG,
      HYPERFRAMES_FFPROBE_PATH: FFPROBE,
      HYPERFRAMES_HISTORY_ROOT: join(home, "hyperframes"),
    };
    if (canDownload() && !(env.HYPERFRAMES_WHISPER_PATH && existsSync(env.HYPERFRAMES_WHISPER_PATH))) {
      onProgress(0, "download");
      env.HYPERFRAMES_WHISPER_PATH = await download(home, (p) => onProgress(p * 0.3, "download"), signal);
    }
    const dir = join(home, "tmp", `transcribe-${Date.now()}`);
    await mkdir(dir, { recursive: true });
    try {
      await transcribe(file, language, dir, env, onProgress, signal);
      const words: { text: string; start: number; end: number }[] = JSON.parse(
        await readFile(join(dir, "transcript.json"), "utf8"),
      );
      return words.map(({ text, start, end }) => ({ text, start, end }));
    } finally {
      await rm(dir, { recursive: true, force: true, maxRetries: 5 });
    }
  };
}

function transcribe(
  file: string,
  language: Language,
  dir: string,
  env: NodeJS.ProcessEnv,
  onProgress: Parameters<Transcriber>[2],
  signal: AbortSignal,
) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const child = spawn(
      process.execPath,
      [HYPERFRAMES_BIN, "transcribe", file, "-d", dir, "--engine", "whisper", "-m", "small", "-l", language, "--json"],
      {
        cwd: dir,
        env,
        windowsHide: true,
        detached: process.platform !== "win32",
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    const log: string[] = [];
    // Con --json el progreso sale por stderr como líneas JSON y el resultado final por stdout.
    const onLine = (line: string) => {
      try {
        const event = JSON.parse(line);
        if (event.type === "progress" && event.status === "started") onProgress(0.3, "transcribing");
        if (event.type === "words") onProgress(0.9, "transcribing");
        if (event.ok === false) log.push(event.error?.message ?? line);
      } catch {
        if (line.trim() && log.push(line) > 20) log.shift();
      }
    };
    createInterface(child.stdout).on("line", onLine);
    createInterface(child.stderr).on("line", onLine);
    const stop = () => killTree(child.pid);
    signal.addEventListener("abort", stop, { once: true });
    child.on("error", reject);
    child.on("close", (code) => {
      signal.removeEventListener("abort", stop);
      if (signal.aborted) reject(signal.reason);
      else if (code === 0) resolve();
      else reject(new AppError("transcribe_failed", log.join("\n") || `hyperframes exited with code ${code}`));
    });
  });
}
