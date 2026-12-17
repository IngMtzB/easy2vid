import { join } from "node:path";
import type { Job, ProviderId, Word } from "../shared/api.ts";
import type { Edits } from "./edits.ts";
import { exportVideo } from "./export.ts";
import { applyGlossary } from "./glossary.ts";
import type { Progress } from "./jobs.ts";
import type { Provider } from "./providers.ts";
import { readEdit, type Store } from "./store.ts";
import { groupWords, mergeGroups } from "./subtitles.ts";
import type { Transcriber } from "./whisper.ts";

/** Lo que se puede cambiar por otro igual en las pruebas: las dos cosas que usan red o un programa ajeno. */
export interface Deps {
  transcribe: Transcriber;
  provider: (id: ProviderId) => Provider;
}

export function makeRunner(home: string, store: Store, edits: Edits, deps: Deps) {
  return async (job: Job, onProgress: Progress, signal: AbortSignal): Promise<void> => {
    const { dir, project } = await store.locate(job.videoId);
    if (job.type === "export") return exportVideo(home, dir, onProgress, signal);

    if (job.type === "transcribe") {
      const { source } = await readEdit(dir);
      const heard = await deps.transcribe(join(dir, source.file), project.language, onProgress, signal);
      const words: Word[] = applyGlossary(
        heard.map((w, i) => ({ ...w, id: `w${i}` })),
        project.glossary,
      );
      // Sobre lo que haya ahora, no sobre lo que había al empezar: lo que la persona tocó mientras tanto se queda.
      await edits.update(dir, null, (edit) => ({
        ...edit,
        words,
        subtitles: { ...edit.subtitles, groups: mergeGroups(edit.subtitles.groups, groupWords(words)) },
      }));
    }
  };
}
