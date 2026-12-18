import type { Edit, Project } from "../shared/api.ts";
import { DEFAULT_ACCENT } from "../shared/motions.ts";
import { coverOf } from "../shared/subtitles.ts";
import { AppError } from "./errors.ts";

export const DEFAULT_SILENCE = { minDuration: 0.5, margin: 0.15 };
export const DEFAULT_SUBTITLE_STYLE = { preset: "clean", y: 0.78 } as const;

/** Lo que edit.json no trae de un video recién importado. */
const blank = (): Omit<Edit, "version" | "revision" | "createdAt" | "source" | "format"> => ({
  crop: 0.5,
  words: [],
  cuts: [],
  cutTypes: { silence: true, retake: true, filler: true, loose: true, manual: true },
  silence: { ...DEFAULT_SILENCE, found: null },
  subtitles: { style: { ...DEFAULT_SUBTITLE_STYLE }, groups: [], removed: [] },
  motions: [],
  motionStyle: { accent: DEFAULT_ACCENT, on: true },
});

export function newEdit(source: Edit["source"], format: Edit["format"]): Edit {
  return { version: 2, revision: 1, createdAt: new Date().toISOString(), source, format, ...blank() };
}

/** Abre el edit.json de la base (versión 1, sin palabras ni cortes) con valores por defecto. */
export function migrateEdit(raw: Omit<Partial<Edit>, "version"> & { version?: number }): Edit {
  if (raw.version !== 1 && raw.version !== 2)
    throw new AppError("internal", `Unsupported edit.json version: ${raw.version}`);
  const base = blank();
  // Los edit.json anteriores no traen lo quitado: se abren sin nada quitado.
  const subtitles = { ...base.subtitles, ...raw.subtitles };
  const starts = (raw.words ?? []).map((w) => w.start);
  const duration = raw.source?.duration ?? 0;
  // Las líneas de antes no traen lo que cubren: se saca de sus palabras si las tienen, y si no, de su ventana.
  const groups = subtitles.groups.map((g) => {
    if (g.cover) return g;
    const [first, last] = [g.words[0]?.start, g.words.at(-1)?.start];
    return {
      ...g,
      cover:
        first !== undefined && last !== undefined
          ? coverOf(starts, first, last, duration)
          : { start: g.start, end: g.end },
    };
  });
  return {
    ...base,
    ...raw,
    subtitles: { ...subtitles, groups },
    // Los edit.json anteriores no traen motions: se abren sin ninguno y nada más cambia.
    motionStyle: { ...base.motionStyle, ...raw.motionStyle },
    version: 2,
  } as Edit;
}

export function projectDefaults(raw: Partial<Project> & Pick<Project, "id" | "name" | "createdAt">): Project {
  return { language: "es", glossary: [], provider: "claude", ...raw };
}
