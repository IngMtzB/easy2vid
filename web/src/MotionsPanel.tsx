import { useCallback, useEffect, useRef, useState } from "react";
import {
  CORNERS,
  LAYERS_OF,
  MOTION_LIMITS,
  MOTION_SIZES,
  MOTION_TYPES,
  MOTION_ZONES,
  type Motion,
  type MotionFields,
  type MotionType,
  type Project,
  type ProjectImage,
} from "../../shared/api.ts";
import { isBehind } from "../../shared/motions.ts";
import { api, errorCode } from "./api.ts";
import { ErrorNote } from "./ErrorNote.tsx";
import { type ErrorKey, precise, useT } from "./i18n.ts";
import { JobNote } from "./JobNote.tsx";
import { NumberField } from "./NumberField.tsx";
import { PROVIDER_NAMES } from "./ProjectSettings.tsx";
import { useDelayed } from "./useDelayed.ts";
import { isActive, type VideoState } from "./useVideo.ts";

/** El motion que se agrega: del tiempo donde está la reproducción, con textos de ejemplo. */
function sample(type: MotionType, t: ReturnType<typeof useT>, image: string): Partial<MotionFields> {
  const s = t.motionSample;
  if (type === "title") return { title: s.title };
  if (type === "side") return { items: s.side };
  if (type === "card") return { title: s.card[0], items: s.card.slice(1) };
  if (type === "stat") return { value: s.stat[0], label: s.stat[1] };
  if (type === "scene") return { kicker: s.scene[0], title: s.scene[1], items: s.scene.slice(2) };
  return { image };
}

/** Un texto que se guarda un momento después de escribir, o al salir del campo. */
function TextField({
  label,
  value,
  max,
  lines,
  maxLines,
  onCommit,
}: {
  label: string;
  value: string;
  max: number;
  lines?: number;
  maxLines?: number;
  onCommit: (value: string) => void;
}) {
  const [text, setText] = useState(value);
  const delayed = useDelayed((v: string) => v !== value && onCommit(v));
  const change = (v: string) => {
    setText(v);
    delayed.schedule(v);
  };
  const t = useT();
  if (lines) {
    const rows = text.split("\n").filter((l) => l.trim());
    const over = (maxLines !== undefined && rows.length > maxLines) || rows.some((l) => l.trim().length > max);
    return (
      <label className="field">
        {label}
        <textarea rows={lines} value={text} onChange={(e) => change(e.target.value)} onBlur={delayed.flush} />
        <small className={over ? "error" : "muted"}>{t.linesLimit(maxLines ?? lines, max)}</small>
      </label>
    );
  }
  return (
    <label className="field">
      {label}
      <input type="text" maxLength={max} value={text} onChange={(e) => change(e.target.value)} onBlur={delayed.flush} />
      <small className="muted">{t.charsLimit(text.length, max)}</small>
    </label>
  );
}

export function MotionsPanel({
  state,
  project,
  selected,
  onSelect,
  sourceTime,
  onImagesChange,
}: {
  state: VideoState;
  project: Project;
  selected: string | null;
  onSelect: (id: string | null) => void;
  sourceTime: number;
  onImagesChange: () => void;
}) {
  const t = useT();
  const { edit, jobs, mattes, missing } = state;
  const [type, setType] = useState<MotionType>("title");
  const [loaded, setImages] = useState<ProjectImage[] | null>(null);
  const images = loaded ?? [];
  const [imageError, setImageError] = useState<ErrorKey | null>(null);
  const [uploading, setUploading] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const loadImages = useCallback(() => api.images(project.id).then(setImages, () => {}), [project.id]);
  // Tras subir o borrar, la vista previa se recarga: ya no dibuja lo borrado ni se queda sin lo nuevo.
  const imagesChanged = () => loadImages().then(onImagesChange);
  useEffect(() => void loadImages(), [loadImages]);
  const motion = edit.motions.find((m) => m.id === selected);
  const typeName = (m: Motion) => t.motionTypes[m.type];
  const exists = (id: string) => images.some((i) => i.id === id);
  const gone = (m: Motion) => loaded !== null && m.type === "image" && !exists(m.fields.image);
  const waiting = edit.motionStyle.on
    ? edit.motions.filter((m) => m.on && m.layer === "behind" && !isBehind(m, mattes))
    : [];
  // La lista se arma con la edición vigente cuando el cambio sale, no con la del último dibujo.
  const change = (id: string, changes: Partial<Omit<Motion, "fields">> & { fields?: Partial<MotionFields> }) =>
    state.patch((latest) => ({ motions: latest.motions.map((m) => (m.id === id ? { ...m, ...changes } : m)) }));
  // Los interruptores muestran su estado nuevo al instante y vuelven al guardado si no se pudo guardar.
  const [shownOn, setShownOn] = useState<Record<string, boolean>>({});
  const flip = async (key: string, on: boolean, save: () => Promise<boolean>) => {
    setShownOn((s) => ({ ...s, [key]: on }));
    await save();
    setShownOn(({ [key]: _gone, ...rest }) => rest);
  };
  const accent = useDelayed((value: string) => state.patch({ motionStyle: { accent: value } }), 400);
  const [accentValue, setAccentValue] = useState(edit.motionStyle.accent);
  useEffect(() => setAccentValue(edit.motionStyle.accent), [edit.motionStyle.accent]);

  const add = async () => {
    let before = new Set<string>();
    const { duration } = edit.source;
    const start = Math.min(Math.round(sourceTime * 10) / 10, Math.max(0, duration - 1));
    const end = Math.min(duration, start + (type === "scene" ? 4 : 3));
    const layer = LAYERS_OF[type][0];
    const saved = await state.patch((latest) => {
      before = new Set(latest.motions.map((m) => m.id));
      return {
        motions: [
          ...latest.motions,
          { type, start, end, layer, fields: sample(type, t, images[0]?.id ?? ""), on: true, reason: "" },
        ],
      };
    });
    if (saved) onSelect(state.latest().motions.find((m) => !before.has(m.id))?.id ?? null);
  };

  const upload = async (picked: File | undefined) => {
    if (!picked) return;
    setImageError(null);
    setUploading(true);
    try {
      const { id } = await api.uploadImage(project.id, picked);
      await imagesChanged();
      if (motion?.type === "image") await change(motion.id, { fields: { image: id } });
    } catch (e) {
      setImageError(errorCode(e));
    } finally {
      setUploading(false);
      if (file.current) file.current.value = "";
    }
  };

  const itemsLabel = (m: Motion) =>
    m.type === "side" ? t.fieldPhrases : m.type === "scene" ? t.fieldSteps : t.fieldItems;
  const edited = (m: Motion) => {
    const f = m.fields;
    return f.title || f.value || f.items[0] || f.kicker || (m.type === "image" ? t.motionTypes.image : "");
  };

  return (
    <section className="tab-body" aria-label={t.tabMotions}>
      <fieldset className="switches">
        <legend>{t.motionsList}</legend>
        <label className="switch">
          <input
            type="checkbox"
            checked={shownOn.all ?? edit.motionStyle.on}
            onChange={(e) =>
              void flip("all", e.target.checked, () => state.patch({ motionStyle: { on: e.target.checked } }))
            }
          />
          {t.motionsOn}
        </label>
        <label className="field">
          {t.accent}
          <input
            type="color"
            value={accentValue}
            onChange={(e) => {
              setAccentValue(e.target.value);
              accent.schedule(e.target.value);
            }}
            onBlur={accent.flush}
          />
        </label>
      </fieldset>

      <div className="row">
        <label className="field">
          {t.motionType}
          <select value={type} onChange={(e) => setType(e.target.value as MotionType)}>
            {MOTION_TYPES.map((m) => (
              <option key={m} value={m}>
                {t.motionTypes[m]}
              </option>
            ))}
          </select>
        </label>
        <button type="button" disabled={type === "image" && images.length === 0} onClick={() => void add()}>
          {t.addMotion}
        </button>
      </div>
      <p className="muted">
        {t.motionTypeHint[type]} {type === "image" && images.length === 0 && t.needImage}
      </p>

      <div className="row">
        <button
          type="button"
          disabled={isActive(jobs.motions) || edit.words.length === 0}
          aria-describedby="motions-agent-hint"
          onClick={() => state.start("motions")}
        >
          {t.askMotions}
        </button>
      </div>
      <p className="muted" id="motions-agent-hint">
        {t.motionsAgentHint(PROVIDER_NAMES[project.provider])}
      </p>
      <JobNote job={jobs.motions} />

      {waiting.length > 0 && (
        <div className="notice" role="status">
          <p>{t.behindPending(waiting.length)}</p>
          {isActive(jobs.matte) ? (
            <JobNote job={jobs.matte} />
          ) : (
            <>
              <p className="muted">{t.matteHint}</p>
              {missing.length > 0 && (
                <button type="button" onClick={() => state.start("matte")}>
                  {t.computeMattes}
                </button>
              )}
              <JobNote job={jobs.matte} />
            </>
          )}
        </div>
      )}

      {motion ? (
        <fieldset className="line">
          <legend>
            {t.thisMotion}: {typeName(motion)}
          </legend>
          {motion.source === "agent" && motion.reason && (
            <p className="muted">
              {t.motionByAgent}: {motion.reason}
            </p>
          )}
          {gone(motion) && (
            <p className="error" role="alert">
              {t.imageGone}
            </p>
          )}
          {(motion.type === "title" || motion.type === "card" || motion.type === "scene") && (
            <TextField
              key={`${motion.id}:title:${motion.fields.title}`}
              label={t.fieldTitle}
              value={motion.fields.title}
              max={MOTION_LIMITS.title}
              onCommit={(title) => change(motion.id, { fields: { title } })}
            />
          )}
          {motion.type === "scene" && (
            <TextField
              key={`${motion.id}:kicker:${motion.fields.kicker}`}
              label={t.fieldKicker}
              value={motion.fields.kicker}
              max={MOTION_LIMITS.kicker}
              onCommit={(kicker) => change(motion.id, { fields: { kicker } })}
            />
          )}
          {motion.type === "stat" && (
            <>
              <TextField
                key={`${motion.id}:value:${motion.fields.value}`}
                label={t.fieldValue}
                value={motion.fields.value}
                max={MOTION_LIMITS.value}
                onCommit={(value) => change(motion.id, { fields: { value } })}
              />
              <TextField
                key={`${motion.id}:label:${motion.fields.label}`}
                label={t.fieldLabel}
                value={motion.fields.label}
                max={MOTION_LIMITS.label}
                onCommit={(label) => change(motion.id, { fields: { label } })}
              />
            </>
          )}
          {(motion.type === "side" || motion.type === "card" || motion.type === "scene") && (
            <TextField
              key={`${motion.id}:items:${motion.fields.items.join("\n")}`}
              label={itemsLabel(motion)}
              value={motion.fields.items.join("\n")}
              max={MOTION_LIMITS.item}
              lines={4}
              maxLines={MOTION_LIMITS.items[motion.type as "side" | "card" | "scene"][1]}
              onCommit={(text) => {
                const [min, max] = MOTION_LIMITS.items[motion.type as "side" | "card" | "scene"];
                const items = text
                  .split("\n")
                  .map((l) => l.trim().slice(0, MOTION_LIMITS.item))
                  .filter(Boolean)
                  .slice(0, max);
                if (items.length >= min) void change(motion.id, { fields: { items } });
              }}
            />
          )}
          {motion.type === "image" && (
            <>
              <label className="field">
                {t.chooseImage}
                <select
                  value={exists(motion.fields.image) ? motion.fields.image : ""}
                  onChange={(e) => change(motion.id, { fields: { image: e.target.value } })}
                >
                  {!exists(motion.fields.image) && <option value="" />}
                  {images.map((image, i) => (
                    <option key={image.id} value={image.id}>
                      {t.imageOf(i + 1)}
                    </option>
                  ))}
                </select>
              </label>
              {motion.layer === "full" && (
                <fieldset className="row positions">
                  <legend>{t.cameraCorner}</legend>
                  {CORNERS.map((corner) => (
                    <button
                      key={corner}
                      type="button"
                      aria-pressed={motion.fields.corner === corner}
                      onClick={() => change(motion.id, { fields: { corner } })}
                    >
                      {t.cornerNames[corner]}
                    </button>
                  ))}
                </fieldset>
              )}
            </>
          )}
          <div className="fields">
            <NumberField
              label={t.motionStart}
              value={motion.start}
              min={0}
              max={edit.source.duration}
              onCommit={(start) => change(motion.id, { start })}
            />
            <NumberField
              label={t.motionEnd}
              value={motion.end}
              min={0}
              max={edit.source.duration}
              onCommit={(end) => change(motion.id, { end })}
            />
          </div>
          {LAYERS_OF[motion.type].length > 1 && (
            <fieldset className="row positions">
              <legend>{t.motionLayer}</legend>
              {LAYERS_OF[motion.type].map((layer) => (
                <button
                  key={layer}
                  type="button"
                  aria-pressed={motion.layer === layer}
                  onClick={() => change(motion.id, { layer })}
                >
                  {t.motionLayers[layer]}
                </button>
              ))}
            </fieldset>
          )}
          {motion.type !== "scene" && !(motion.type === "image" && motion.layer === "full") && (
            <fieldset className="zones">
              <legend>{t.motionZone}</legend>
              {MOTION_ZONES.map((zone) => (
                <button
                  key={zone}
                  type="button"
                  aria-pressed={motion.zone === zone}
                  aria-label={t.zoneNames[zone]}
                  title={t.zoneNames[zone]}
                  onClick={() => change(motion.id, { zone })}
                />
              ))}
            </fieldset>
          )}
          <fieldset className="row positions">
            <legend>{t.motionSize}</legend>
            {MOTION_SIZES.map((size) => (
              <button
                key={size}
                type="button"
                aria-pressed={motion.size === size}
                onClick={() => change(motion.id, { size })}
              >
                {t.sizeNames[size]}
              </button>
            ))}
          </fieldset>
          <button
            type="button"
            onClick={() => {
              void state.patch((latest) => ({ motions: latest.motions.filter((m) => m.id !== motion.id) }));
              onSelect(null);
            }}
          >
            {t.removeMotion}
          </button>
        </fieldset>
      ) : (
        <p className="muted">{t.pickMotion}</p>
      )}

      <fieldset className="look">
        <legend>{t.projectImages}</legend>
        <input
          ref={file}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          hidden
          aria-label={t.uploadImage}
          onChange={(e) => void upload(e.target.files?.[0])}
        />
        <div className="row">
          <button type="button" disabled={uploading} onClick={() => file.current?.click()}>
            {uploading ? t.uploadingImage : t.uploadImage}
          </button>
        </div>
        <p className="muted">{t.imageHint}</p>
        {imageError && <ErrorNote code={imageError} />}
        {images.length === 0 ? (
          <p className="muted">{t.noImages}</p>
        ) : (
          <ul className="thumbs" aria-label={t.projectImages}>
            {images.map((image, i) => (
              <li key={image.id}>
                <img src={`/api/projects/${project.id}/images/${image.id}`} alt={t.imageOf(i + 1)} />
                <button
                  type="button"
                  aria-label={`${t.deleteImage}: ${t.imageOf(i + 1)}`}
                  onClick={() =>
                    void api
                      .deleteImage(project.id, image.id)
                      .then(imagesChanged)
                      .catch((e) => setImageError(errorCode(e)))
                  }
                >
                  {t.deleteImage}
                </button>
              </li>
            ))}
          </ul>
        )}
      </fieldset>

      {edit.motions.length === 0 ? (
        <div className="empty">
          <p>{t.noMotions}</p>
          <p className="muted">{t.noMotionsHint}</p>
        </div>
      ) : (
        <ul className="cuts" aria-label={t.motionsList}>
          {edit.motions.map((m) => (
            <li key={m.id} data-active={m.on} data-selected={m.id === selected}>
              <input
                type="checkbox"
                aria-label={t.motionSwitch(typeName(m), precise(m.start))}
                checked={shownOn[m.id] ?? m.on}
                onChange={(e) => void flip(m.id, e.target.checked, () => change(m.id, { on: e.target.checked }))}
              />
              <div>
                <span className="badge">{typeName(m)}</span>
                <button
                  type="button"
                  className="link"
                  aria-label={t.goToMotion(precise(m.start))}
                  onClick={() => onSelect(m.id)}
                >
                  {precise(m.start)} – {precise(m.end)}
                </button>
                <p className="muted">{edited(m)}</p>
                {m.source === "agent" && m.reason && <p className="muted">{m.reason}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
