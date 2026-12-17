import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ProviderId } from "../shared/api.ts";
import { AppError } from "./errors.ts";
import { runProgram } from "./program.ts";

/** Una sola función: texto y esquema entran, JSON sale. Lo que se hace con él se valida aparte. */
export interface Provider {
  id: ProviderId;
  run(prompt: string, schema: object, signal: AbortSignal): Promise<unknown>;
}

export const PROVIDER_TIMEOUT = 5 * 60_000;

/** Saca un objeto JSON de un texto que puede traer cercas de código o avisos alrededor. */
export function extractJson(text: string): unknown {
  const candidates = [text.trim(), text.replace(/```(?:json)?/gi, "").trim()];
  const [first, last] = [text.indexOf("{"), text.lastIndexOf("}")];
  if (first >= 0 && last > first) candidates.push(text.slice(first, last + 1));
  for (const candidate of candidates)
    try {
      return JSON.parse(candidate);
    } catch {}
  throw new AppError("provider_failed", "The answer is not JSON");
}

const asObject = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};

export function parseClaude(stdout: string): unknown {
  const out = asObject(extractJson(stdout));
  if (out.is_error) throw new AppError("provider_failed", String(out.result ?? "claude reported an error"));
  if (out.structured_output !== undefined) return out.structured_output;
  return extractJson(String(out.result ?? ""));
}

export function parseGemini(stdout: string): unknown {
  const out = asObject(extractJson(stdout));
  if (out.error)
    throw new AppError("provider_failed", String(asObject(out.error).message ?? "gemini reported an error"));
  return extractJson(String(out.response ?? ""));
}

type Command = (schema: object) => { name: string; args: string[]; parse: (stdout: string) => unknown };

const COMMANDS: Record<ProviderId, Command> = {
  claude: (schema) => ({
    name: "claude",
    args: [
      "-p",
      "--output-format",
      "json",
      "--json-schema",
      JSON.stringify(schema),
      "--tools",
      "",
      "--setting-sources",
      "",
      "--strict-mcp-config",
      "--no-session-persistence",
    ],
    parse: parseClaude,
  }),
  // El prompt real va por stdin; el texto fijo solo evita que gemini abra su modo interactivo.
  gemini: () => ({
    name: "gemini",
    args: [
      "-p",
      "Follow the instructions you receive on stdin and answer only with the JSON.",
      "--approval-mode",
      "plan",
      "--skip-trust",
      "-o",
      "json",
    ],
    parse: parseGemini,
  }),
};

/** Corre el programa que la persona ya instaló y con el que ya inició sesión. Nunca toca sus credenciales. */
export function cliProvider(id: ProviderId, timeout = PROVIDER_TIMEOUT): Provider {
  return {
    id,
    async run(prompt, schema, signal) {
      const { name, args, parse } = COMMANDS[id](schema);
      // Carpeta vacía: el programa no ve ningún archivo del proyecto.
      const cwd = await mkdtemp(join(tmpdir(), "easy2vid-agent-"));
      try {
        const { code, stdout, stderr } = await runProgram(name, args, { stdin: prompt, cwd, timeout, signal });
        try {
          return parse(stdout);
        } catch (error) {
          if (code !== 0 && error instanceof AppError)
            throw new AppError("provider_failed", stderr.trim().slice(-500) || `${name} exited with code ${code}`);
          throw error;
        }
      } finally {
        await rm(cwd, { recursive: true, force: true, maxRetries: 5 });
      }
    },
  };
}

export async function programVersion(name: string): Promise<string | null> {
  try {
    const cwd = tmpdir();
    const { code, stdout } = await runProgram(name, ["--version"], {
      cwd,
      timeout: 15_000,
      signal: new AbortController().signal,
    });
    return code === 0 ? (stdout.match(/\d+\.\d+\.\d+\S*/)?.[0] ?? "?") : null;
  } catch {
    return null;
  }
}
