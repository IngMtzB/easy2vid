import {
  CUT_TYPES,
  type Cut,
  type Edit,
  type EditPatch,
  type Language,
  SUBTITLE_PRESETS,
  type SubtitleGroup,
  type SubtitleStyle,
} from "../shared/api.ts";

import { mergeRanges } from "../shared/timeline.ts";
import { mergeDetected } from "./cuts.ts";
import { AppError } from "./errors.ts";
import { patchMotionStyle, patchMotions } from "./motions.ts";
import { silenceCuts, silenceReason } from "./silence.ts";
import { newId } from "./store.ts";
import { regroup } from "./subtitles.ts";

const MAX_ITEMS = 5000;
const MAX_TEXT = 300;
const bad = (message: string): never => {
  throw new AppError("invalid_request", message);
};
const isNumber = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const num = (v: unknown, min: number, max: number, what: string): number =>
  isNumber(v, min, max) ? v : bad(`${what} must be a number from ${min} to ${max}`);
const round = (n: number) => Math.round(n * 1000) / 1000;

function checkRange(start: unknown, end: unknown, duration: number, what: string): [number, number] {
  const [s, e] = [num(start, 0, duration, `${what} start`), num(end, 0, duration, `${what} end`)];
  return s < e ? [round(s), round(e)] : bad(`${what}: start must be before end`);
}

function patchCuts(edit: Edit, input: NonNullable<EditPatch["cuts"]>, language: Language): Cut[] {
  if (!Array.isArray(input) || input.length > MAX_ITEMS) bad("cuts must be a list");
  const known = new Map(edit.cuts.map((c) => [c.id, c]));
  const seen = new Set<string>();
  const next = input.map((item): Cut => {
    const old = item.id === undefined ? undefined : (known.get(item.id) ?? bad(`unknown cut id ${item.id}`));
    if (old) {
      if (seen.has(old.id)) bad(`repeated cut id ${old.id}`);
      seen.add(old.id);
      if (item.type !== undefined && item.type !== old.type) bad("the type of a cut cannot change");
    } else if (item.type !== undefined && item.type !== "manual") bad("only manual cuts can be added");
    const [start, end] = checkRange(item.start, item.end, edit.source.duration, "cut");
    const on = item.on ?? old?.on ?? true;
    if (typeof on !== "boolean") bad("cut on must be true or false");
    let reason = item.reason ?? old?.reason ?? "";
    // El motivo de un silencio dice cuánto dura: si se movió un borde y el texto es el de siempre, se pone al día.
    if (old?.type === "silence" && reason === old.reason && (old.start !== start || old.end !== end))
      reason = silenceReason(language, end - start);
    if (typeof reason !== "string" || reason.length > MAX_TEXT) bad("reason is too long");
    const changed = !old || old.start !== start || old.end !== end || old.on !== on;
    return {
      id: old?.id ?? newId(),
      type: old?.type ?? "manual",
      start,
      end,
      reason,
      on,
      edited: old ? old.edited || changed : true,
    };
  });
  for (const old of edit.cuts)
    if (old.type !== "manual" && !seen.has(old.id)) bad(`cut ${old.id} cannot be removed, only turned off`);
  return next.sort((a, b) => a.start - b.start);
}

const tokens = (text: string) => text.trim().split(/\s+/).filter(Boolean);

function patchGroups(edit: Edit, input: NonNullable<EditPatch["groups"]>): SubtitleGroup[] {
  if (!Array.isArray(input) || input.length > MAX_ITEMS) bad("groups must be a list");
  const known = new Map(edit.subtitles.groups.map((g) => [g.id, g]));
  const seen = new Set<string>();
  return input
    .map((item): SubtitleGroup => {
      const old = known.get(item.id) ?? bad(`unknown subtitle id ${item.id}`);
      if (seen.has(old.id)) bad(`repeated subtitle id ${old.id}`);
      seen.add(old.id);
      const [start, end] = checkRange(item.start ?? old.start, item.end ?? old.end, edit.source.duration, "subtitle");
      let { words } = old;
      const text = item.text;
      if (text !== undefined) {
        if (typeof text !== "string" || text.length > MAX_TEXT || !text.trim())
          bad(`subtitle text must have 1 to ${MAX_TEXT} characters`);
        const parts = tokens(text);
        if (parts.join(" ") !== words.map((w) => w.text).join(" "))
          // Mismas palabras de número: cada una conserva su tiempo. Si no, se reparten en la ventana.
          words =
            parts.length === words.length
              ? words.map((w, i) => ({ ...w, text: parts[i] ?? w.text }))
              : parts.map((part, i) => ({
                  text: part,
                  start: round(start + ((end - start) * i) / parts.length),
                  end: round(start + ((end - start) * (i + 1)) / parts.length),
                }));
      }
      const style = item.style === undefined ? old.style : checkStyle(item.style);
      const changed =
        start !== old.start ||
        end !== old.end ||
        JSON.stringify([words, style]) !== JSON.stringify([old.words, old.style]);
      return {
        id: old.id,
        cover: old.cover, // lo que representa no cambia al editar su texto, tiempos, posición o estilo
        start,
        end,
        words,
        ...(style && Object.keys(style).length ? { style } : {}),
        edited: old.edited || changed,
      };
    })
    .sort((a, b) => a.start - b.start);
}

function checkStyle(style: Partial<SubtitleStyle>): Partial<SubtitleStyle> {
  const out: Partial<SubtitleStyle> = {};
  if (style.preset !== undefined)
    out.preset = SUBTITLE_PRESETS.includes(style.preset) ? style.preset : bad("unknown subtitle style");
  if (style.y !== undefined) out.y = num(style.y, 0, 1, "subtitle position");
  return out;
}

/** Aplica un cambio validado a una copia de edit.json. Si algo no es válido, nada cambia. */
export function applyPatch(
  current: Edit,
  patch: EditPatch,
  language: Language,
  /** Las imágenes que existen en el proyecto, para los motions de imagen. */
  images: ReadonlySet<string> = new Set(),
): Edit {
  const edit = structuredClone(current);
  if (patch.cutTypes) {
    for (const [type, on] of Object.entries(patch.cutTypes)) {
      if (!CUT_TYPES.includes(type as Cut["type"]) || typeof on !== "boolean")
        bad(`unknown cut type or value: ${type}`);
      edit.cutTypes[type as Cut["type"]] = on;
    }
  }
  if (patch.cuts) edit.cuts = patchCuts(edit, patch.cuts, language);
  if (patch.silence) {
    const { minDuration, margin } = patch.silence;
    if (minDuration !== undefined) edit.silence.minDuration = num(minDuration, 0.2, 10, "minimum pause");
    if (margin !== undefined) edit.silence.margin = num(margin, 0, 2, "margin");
    // Las pausas ya están medidas: cambiar el margen no necesita volver a oír el audio.
    if (edit.silence.found) edit.cuts = mergeDetected(edit.cuts, silenceCuts(edit.silence, language), ["silence"]);
  }
  if (patch.groups) {
    const next = patchGroups(edit, patch.groups);
    // Lo que ya no está en la lista lo quitó la persona: se guarda su tiempo para que no vuelva.
    const gone = edit.subtitles.groups.filter((g) => !next.some((n) => n.id === g.id));
    edit.subtitles.removed = mergeRanges([...edit.subtitles.removed, ...gone.map((g) => g.cover)]);
    edit.subtitles.groups = next;
  }
  if (patch.subtitleStyle) edit.subtitles.style = { ...edit.subtitles.style, ...checkStyle(patch.subtitleStyle) };
  if (patch.motions) edit.motions = patchMotions(edit, patch.motions, images);
  if (patch.motionStyle) edit.motionStyle = patchMotionStyle(edit, patch.motionStyle);
  if (patch.format !== undefined)
    edit.format = patch.format === "9:16" || patch.format === "16:9" ? patch.format : bad("unknown format");
  if (patch.crop !== undefined) edit.crop = num(patch.crop, 0, 1, "crop");
  if (patch.restoreSubtitles !== undefined) {
    if (typeof patch.restoreSubtitles !== "boolean") bad("restoreSubtitles must be true or false");
    if (patch.restoreSubtitles) edit.subtitles.removed = [];
  }
  // Las líneas siguen a los cortes: lo que queda se reparte de nuevo, y restaurar un corte devuelve sus palabras.
  return patch.cuts || patch.cutTypes || patch.silence || patch.restoreSubtitles ? regroup(edit) : edit;
}
