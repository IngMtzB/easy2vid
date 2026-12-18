import type { Health } from "../shared/api.ts";
import { health as base } from "./media.ts";
import { programVersion } from "./providers.ts";
import { WHISPER_WIN, whisperAvailable } from "./whisper.ts";

let cached: { at: number; programs: Promise<[string | null, string | null]> } | null = null;

/** Las versiones de claude y gemini se piden al programa; se recuerdan unos segundos porque cada una tarda. */
const programs = () => {
  if (!cached || Date.now() - cached.at > 30_000)
    cached = { at: Date.now(), programs: Promise.all([programVersion("claude"), programVersion("gemini")]) };
  return cached.programs;
};

export async function health(): Promise<Health> {
  const [core, [claude, gemini]] = await Promise.all([base(), programs()]);
  const tool = (version: string | null) => ({ available: version !== null, version });
  return {
    ...core,
    tools: {
      ...core.tools,
      whisper: { available: whisperAvailable(), version: process.platform === "win32" ? WHISPER_WIN.version : null },
      claude: tool(claude),
      gemini: tool(gemini),
    },
  };
}
