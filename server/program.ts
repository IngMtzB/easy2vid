import { execFile, spawn } from "node:child_process";
import { statSync } from "node:fs";
import { delimiter, extname, join } from "node:path";
import { AppError } from "./errors.ts";

/** Busca un programa en el PATH como lo haría el sistema (con PATHEXT en Windows). */
export function findProgram(name: string): string | null {
  const exts = process.platform === "win32" ? (process.env.PATHEXT ?? ".EXE;.CMD").split(";") : [""];
  for (const dir of (process.env.PATH ?? "").split(delimiter).filter(Boolean))
    for (const ext of ["", ...exts]) {
      const file = join(dir, name + ext.toLowerCase());
      try {
        if (statSync(file).isFile() && (ext !== "" || extname(name) !== "" || process.platform !== "win32"))
          return file;
      } catch {}
    }
  return null;
}

/** cmd.exe interpreta estos caracteres aunque el argumento vaya entre comillas con barras: no hay forma de escaparlos. */
const UNSAFE = /[&|<>^%!\r\n\0]/;
/** La ruta del programa siempre va entre comillas: ahí & ! ^ | < > ( ) son texto. Solo % se expande (y las comillas la cortan). */
const PATH_UNSAFE = /["%\r\n\0]/;

/** Argumento para cmd.exe. Solo se usa con textos fijos del programa: el texto de la persona va por stdin. */
const quote = (arg: string) =>
  arg === "" || /[\s"&|<>^%()]/.test(arg) ? `"${arg.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, "$1$1")}"` : arg;

export function killTree(pid: number | undefined): void {
  if (!pid) return;
  if (process.platform === "win32")
    execFile("taskkill", ["/pid", String(pid), "/T", "/F"], { windowsHide: true }, () => {});
  else
    try {
      process.kill(-pid, "SIGKILL");
    } catch {}
}

export interface RunOptions {
  stdin?: string;
  cwd: string;
  timeout: number;
  signal: AbortSignal;
}

/** Corre un programa ya instalado y devuelve su salida. Un .cmd (los de npm en Windows) pasa por cmd.exe. */
export function runProgram(name: string, args: string[], { stdin = "", cwd, timeout, signal }: RunOptions) {
  return new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve, reject) => {
    signal.throwIfAborted();
    const path = findProgram(name);
    if (!path) return reject(new AppError("provider_missing", `${name} is not installed or not in the PATH`));
    const shell = /\.(cmd|bat)$/i.test(path);
    if (shell && PATH_UNSAFE.test(path))
      return reject(
        new AppError(
          "provider_failed",
          `The installed path of ${name} has a character that cmd.exe would expand (% or a quote): ${path}. Install it in a folder without it.`,
        ),
      );
    // Hoy los argumentos son fijos; si algún día entra uno con un carácter peligroso, que falle y no se ejecute.
    if (shell && args.some((a) => UNSAFE.test(a)))
      return reject(new AppError("provider_failed", `unsafe character in a command argument for ${name}`));
    const child = spawn(shell ? quote(path) : path, shell ? args.map(quote) : args, {
      cwd,
      shell,
      windowsHide: true,
      detached: process.platform !== "win32",
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    let failure: Error | null = null;
    child.stdout.setEncoding("utf8").on("data", (d) => (stdout += d));
    child.stderr.setEncoding("utf8").on("data", (d) => (stderr += d));
    child.stdin.on("error", () => {}); // si el programa termina antes de leer todo
    child.stdin.end(stdin);
    const stop = (error: Error) => {
      failure ??= error;
      killTree(child.pid);
    };
    const timer = setTimeout(
      () => stop(new AppError("provider_failed", `${name} did not answer in ${timeout / 1000} s`)),
      timeout,
    );
    const onAbort = () => stop(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
    child.on("error", (error) => {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      reject(new AppError("provider_missing", `${name} could not start: ${error.message}`));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      if (failure) reject(failure);
      else resolve({ code, stdout, stderr });
    });
  });
}
