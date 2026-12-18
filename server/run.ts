import { join } from "node:path";
import { AGENT_TYPES, type Job, type ProviderId, type Word } from "../shared/api.ts";
import { editKept, finalDuration } from "../shared/timeline.ts";
import { askAgent, proposalsToCuts } from "./agent.ts";
import { mergeDetected } from "./cuts.ts";
import type { Edits } from "./edits.ts";
import { AppError } from "./errors.ts";
import { exportVideo } from "./export.ts";
import { applyGlossary } from "./glossary.ts";
import { stageImages } from "./images.ts";
import type { Progress } from "./jobs.ts";
import { ensureMattes, type MatteMaker, readMattes } from "./matte.ts";
import { mergeAgentMotions } from "./motions.ts";
import { askMotions, keptWords, proposalsToMotions } from "./motionsAgent.ts";
import type { Provider } from "./providers.ts";
import { detectSilences, silenceCuts } from "./silence.ts";
import { readEdit, type Store } from "./store.ts";
import { regroup } from "./subtitles.ts";
import type { Transcriber } from "./whisper.ts";

/** Lo que se puede cambiar por otro igual en las pruebas: las dos cosas que usan red o un programa ajeno. */
export interface Deps {
  transcribe: Transcriber;
  provider: (id: ProviderId) => Provider;
  /** Corta un tramo y le saca la silueta de la persona (modelo local). */
  matte: MatteMaker;
  /** La exportación en sí. Las pruebas la cambian para no abrir un navegador. */
  render?: typeof exportVideo;
}

export function makeRunner(home: string, store: Store, edits: Edits, deps: Deps) {
  return async (job: Job, onProgress: Progress, signal: AbortSignal): Promise<void> => {
    const { dir, project } = await store.locate(job.videoId);
    const matteProgress = (done: number, total: number) => onProgress(total ? done / total : 1, "matte");

    if (job.type === "export") {
      // Antes de exportar se calculan las siluetas que falten: sin ellas, un motion de atrás saldría al frente.
      const edit = await readEdit(dir); // una sola lectura: las siluetas y el render parten de la misma edición
      await ensureMattes(dir, edit, deps.matte, signal, matteProgress);
      const images = await stageImages(store.projectPath(project.id), dir);
      onProgress(0, "exporting");
      return (deps.render ?? exportVideo)(
        home,
        dir,
        edit,
        { mattes: await readMattes(dir), images },
        onProgress,
        signal,
      );
    }

    if (job.type === "matte") {
      await ensureMattes(dir, await readEdit(dir), deps.matte, signal, matteProgress);
      return;
    }

    if (job.type === "motions") {
      const edit = await readEdit(dir);
      if (edit.words.length === 0) throw new AppError("no_transcript", "Transcribe the video first");
      const words = keptWords(edit);
      const seconds = finalDuration(editKept(edit));
      onProgress(0.5, "agent");
      const proposals = await askMotions(
        deps.provider(project.provider),
        words,
        project.language,
        edit.format,
        seconds,
        signal,
      );
      // Sobre lo que haya ahora: los cortes que rigen al terminar son los que cuentan.
      await edits.update(dir, null, (current) => ({
        ...current,
        motions: mergeAgentMotions(current.motions, proposalsToMotions(proposals, words, current)),
      }));
      return;
    }

    if (job.type === "cuts" && job.methods?.includes("silence")) {
      const { source } = await readEdit(dir);
      onProgress(0.05, "silence");
      const found = await detectSilences(join(dir, source.file), source.duration, signal);
      await edits.update(dir, null, (edit) => {
        const silence = { ...edit.silence, found };
        return regroup({
          ...edit,
          silence,
          cuts: mergeDetected(edit.cuts, silenceCuts(silence, project.language), ["silence"]),
        });
      });
    }

    if (job.type === "cuts" && job.methods?.includes("agent")) {
      const edit = await readEdit(dir);
      if (edit.words.length === 0) throw new AppError("no_transcript", "Transcribe the video first");
      onProgress(0.5, "agent");
      // El agente nunca toca nada: solo propone, y aquí se valida y se aplica.
      const proposals = await askAgent(deps.provider(project.provider), edit.words, project.language, signal);
      // Una detección que falla no pierde la respuesta del agente: sin pausas medidas, los cortes son las palabras.
      const silences =
        edit.silence.found ??
        (await detectSilences(join(dir, edit.source.file), edit.source.duration, signal).catch((error) => {
          if (signal.aborted) throw error;
          return [];
        }));
      const cuts = proposalsToCuts(proposals, edit.words, silences);
      await edits.update(dir, null, (current) =>
        regroup({ ...current, cuts: mergeDetected(current.cuts, cuts, [...AGENT_TYPES]) }),
      );
    }

    if (job.type === "transcribe") {
      const { source } = await readEdit(dir);
      const heard = await deps.transcribe(join(dir, source.file), project.language, onProgress, signal);
      const words: Word[] = applyGlossary(
        heard.map((w, i) => ({ ...w, id: `w${i}` })),
        project.glossary,
      );
      // Sobre lo que haya ahora, no sobre lo que había al empezar: lo que la persona tocó mientras tanto se queda.
      await edits.update(dir, null, (edit) => regroup({ ...edit, words }));
    }
  };
}
