import {
  CORNERS,
  type Edit,
  type EditPatch,
  LAYERS_OF,
  MOTION_LIMITS,
  MOTION_SIZES,
  MOTION_TYPES,
  MOTION_ZONES,
  type Motion,
  type MotionFields,
  type MotionType,
  type Range,
} from "../shared/api.ts";
import { isHex } from "../shared/motions.ts";
import { AppError } from "./errors.ts";
import { newId } from "./store.ts";

const MAX_MOTIONS = 300;
const round = (n: number) => Math.round(n * 1000) / 1000;
const invalid = (message: string): never => {
  throw new AppError("invalid_request", message);
};

export const BLANK_FIELDS: MotionFields = {
  title: "",
  kicker: "",
  items: [],
  value: "",
  label: "",
  image: "",
  corner: "br",
};
export const ZONE_OF: Record<MotionType, Motion["zone"]> = {
  title: "c",
  side: "l",
  card: "c",
  stat: "c",
  scene: "c",
  image: "c",
};

/** Un texto de la persona o del agente: una línea, sin espacios de más y dentro de su límite. HTML no hay: se escapa al dibujar. */
function text(value: unknown, max: number, what: string, fail: (m: string) => never, required = false): string {
  if (typeof value !== "string") return fail(`${what} must be text`);
  const clean = value.trim().replace(/\s+/g, " ");
  if (clean.length > max) return fail(`${what} must have at most ${max} characters`);
  if (required && !clean) return fail(`${what} cannot be empty`);
  return clean;
}

/**
 * Los textos de un motion según su tipo: los que su tipo no usa quedan vacíos. `fail` lanza el error que toque (una
 * petición mala, o una respuesta mala del agente). `images`: las imágenes que existen; `old`: lo que ya tenía, para no
 * rechazar un motion por una imagen borrada que la persona no tocó.
 */
export function checkFields(
  type: MotionType,
  input: Partial<MotionFields> | undefined,
  old: MotionFields | undefined,
  images: ReadonlySet<string>,
  fail: (m: string) => never = invalid,
): MotionFields {
  const f = { ...BLANK_FIELDS, ...old, ...input };
  const out: MotionFields = { ...BLANK_FIELDS };
  const list = (kind: keyof typeof MOTION_LIMITS.items, what: string) => {
    const [min, max] = MOTION_LIMITS.items[kind];
    if (!Array.isArray(f.items)) return fail(`${what} must be a list`);
    if (f.items.length < min || f.items.length > max) return fail(`${what} must have ${min} to ${max} elements`);
    return f.items.map((t, i) => text(t, MOTION_LIMITS.item, `${what}[${i}]`, fail, true));
  };
  if (type === "title") {
    out.title = text(f.title, MOTION_LIMITS.title, "title", fail, true);
    if (out.title.split(" ").length > MOTION_LIMITS.titleWords)
      fail(`title must have at most ${MOTION_LIMITS.titleWords} words`);
  } else if (type === "side") {
    out.items = list("side", "items");
  } else if (type === "card") {
    out.title = text(f.title, MOTION_LIMITS.title, "title", fail, true);
    out.items = list("card", "items");
  } else if (type === "stat") {
    out.value = text(f.value, MOTION_LIMITS.value, "value", fail, true);
    out.label = text(f.label, MOTION_LIMITS.label, "label", fail);
  } else if (type === "scene") {
    out.title = text(f.title, MOTION_LIMITS.title, "title", fail, true);
    out.kicker = text(f.kicker, MOTION_LIMITS.kicker, "kicker", fail);
    out.items = list("scene", "items");
  } else {
    if (typeof f.image !== "string" || !f.image) return fail("image is required");
    if (f.image !== old?.image && !images.has(f.image)) return fail("unknown image");
    out.image = f.image;
    out.corner = CORNERS.includes(f.corner) ? f.corner : fail("unknown corner");
  }
  return out;
}

export const defaultLayer = (type: MotionType) => LAYERS_OF[type][0] as Motion["layer"];

/** Aplica la lista de motions de un cambio: agrega los nuevos, cambia los conocidos y quita los que faltan. */
export function patchMotions(
  edit: Edit,
  input: NonNullable<EditPatch["motions"]>,
  images: ReadonlySet<string>,
): Motion[] {
  if (!Array.isArray(input) || input.length > MAX_MOTIONS) invalid("motions must be a list");
  const known = new Map(edit.motions.map((m) => [m.id, m]));
  const seen = new Set<string>();
  const { duration } = edit.source;
  const next = input.map((item): Motion => {
    const old = item.id === undefined ? undefined : (known.get(item.id) ?? invalid(`unknown motion id ${item.id}`));
    if (old) {
      if (seen.has(old.id)) invalid(`repeated motion id ${old.id}`);
      seen.add(old.id);
      if (item.type !== undefined && item.type !== old.type) invalid("the type of a motion cannot change");
    }
    const type = old?.type ?? item.type;
    if (!type || !MOTION_TYPES.includes(type)) return invalid("unknown motion type");
    const [start, end] = [item.start ?? old?.start, item.end ?? old?.end];
    if (typeof start !== "number" || typeof end !== "number" || !(start >= 0 && end <= duration && start < end))
      invalid(`motion start and end must be numbers in the video, start before end`);
    const layer = item.layer ?? old?.layer ?? defaultLayer(type);
    if (!LAYERS_OF[type].includes(layer)) invalid(`a ${type} motion cannot be in layer ${layer}`);
    const zone = item.zone ?? old?.zone ?? ZONE_OF[type];
    if (!MOTION_ZONES.includes(zone)) invalid("unknown zone");
    const size = item.size ?? old?.size ?? "m";
    if (!MOTION_SIZES.includes(size)) invalid("unknown size");
    const on = item.on ?? old?.on ?? true;
    if (typeof on !== "boolean") invalid("motion on must be true or false");
    const reason = item.reason ?? old?.reason ?? "";
    if (typeof reason !== "string" || reason.length > 200) invalid("reason is too long");
    if (item.fields !== undefined && (typeof item.fields !== "object" || item.fields === null))
      invalid("fields must be an object");
    const fields = checkFields(type, item.fields, old?.fields, images);
    const made: Motion = {
      id: old?.id ?? newId(),
      type,
      start: round(start as number),
      end: round(end as number),
      layer,
      zone,
      size,
      fields,
      on,
      edited: true,
      source: old?.source ?? "manual",
      reason,
    };
    const same = old && JSON.stringify({ ...made, edited: old.edited }) === JSON.stringify(old);
    return { ...made, edited: old ? old.edited || !same : true };
  });
  return next.sort((a, b) => a.start - b.start);
}

export function patchMotionStyle(edit: Edit, style: NonNullable<EditPatch["motionStyle"]>): Edit["motionStyle"] {
  const next = { ...edit.motionStyle };
  if (style.accent !== undefined)
    next.accent = isHex(style.accent) ? style.accent.toLowerCase() : invalid("accent must be a #rrggbb colour");
  if (style.on !== undefined)
    next.on = typeof style.on === "boolean" ? style.on : invalid("motions on must be true or false");
  return next;
}

const overlaps = (a: Range, b: Range) => a.start < b.end - 1e-3 && b.start < a.end - 1e-3;

/**
 * El paso del agente se repite: sus motions que la persona no tocó se reemplazan; los editados y los manuales se quedan.
 * Una propuesta que se encima con uno que se queda, o con otra propuesta anterior, se descarta.
 */
export function mergeAgentMotions(current: Motion[], proposed: Motion[]): Motion[] {
  const keep = current.filter((m) => m.source === "manual" || m.edited);
  const added: Motion[] = [];
  for (const m of [...proposed].sort((a, b) => a.start - b.start))
    if (![...keep, ...added].some((o) => overlaps(o, m))) added.push(m);
  return [...keep, ...added].sort((a, b) => a.start - b.start);
}
