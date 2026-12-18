import type { Edit, Matte, Motion, MotionZone, Range } from "./api.ts";
import { escapeHtml } from "./subtitles.ts";
import { type Kept, mergeRanges, sourceToFinal } from "./timeline.ts";

export const DEFAULT_ACCENT = "#ffc400";
/** Segundos de silueta que se calculan antes y después del motion, para que un ajuste pequeño no obligue a recalcular. */
export const MATTE_MARGIN = 0.5;

/** Lo que la composición necesita saber de fuera de edit.json: siluetas listas e imágenes que aún existen. */
export interface Assets {
  mattes: Matte[];
  /** Ids (nombres de archivo) de las imágenes del proyecto que existen. */
  images: string[];
}
export const NO_ASSETS: Assets = { mattes: [], images: [] };

export const isHex = (value: unknown): value is string => typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value);

/** ¿Las siluetas listas cubren todo el tramo? */
export function matteCovers(mattes: Range[], range: Range): boolean {
  return mergeRanges(mattes).some((r) => r.start <= range.start + 1e-3 && r.end >= range.end - 1e-3);
}

/** Un motion en capa «detrás» se ve detrás solo cuando su silueta está lista; mientras tanto va al frente. */
export const isBehind = (m: Motion, mattes: Range[]) => m.layer === "behind" && matteCovers(mattes, m);

/** Los motions que se dibujan: el interruptor general y el propio encendidos. */
export const shownMotions = (edit: Pick<Edit, "motions" | "motionStyle">): Motion[] =>
  edit.motionStyle.on ? edit.motions.filter((m) => m.on) : [];

/** Una silueta más corta que esto no se calcula: el modelo y la codificación no dan buen resultado con un cuadro. */
const MIN_LENGTH = 0.5;
const floor = (n: number) => Math.floor(n * 1000) / 1000;
const ceil = (n: number) => Math.ceil(n * 1000) / 1000;

/** Los tramos que necesitan silueta: los motions encendidos en capa «detrás», con un margen, unidos. */
export function neededStretches(edit: Edit): Range[] {
  const { duration } = edit.source;
  return mergeRanges(
    shownMotions(edit)
      .filter((m) => m.layer === "behind")
      .map((m) => ({
        start: floor(Math.max(0, m.start - MATTE_MARGIN)),
        end: ceil(Math.min(duration, m.end + MATTE_MARGIN)),
      })),
  );
}

/** Lo que falta de `needed` una vez descontado lo que ya está calculado. Un hueco muy corto se alarga para poder calcularse. */
export function missingStretches(needed: Range[], have: Range[], duration: number): Range[] {
  const covered = mergeRanges(have);
  const gaps: Range[] = [];
  for (const r of needed) {
    let from = r.start;
    for (const c of covered) {
      if (c.end <= from + 1e-3 || c.start >= r.end) continue;
      if (c.start > from + 1e-3) gaps.push({ start: from, end: c.start });
      from = Math.max(from, c.end);
    }
    if (from < r.end - 1e-3) gaps.push({ start: from, end: r.end });
  }
  return gaps.map((g) => {
    const end = Math.min(duration, Math.max(g.end, g.start + MIN_LENGTH));
    return { start: Math.max(0, Math.min(g.start, end - MIN_LENGTH)), end };
  });
}

const sec = (n: number) => String(Math.round(n * 10000) / 10000);
const px = (n: number) => `${Math.round(n)}px`;
const SCALE = { s: 0.75, m: 1, l: 1.3 } as const;
const MIN_SHOWN = 0.1;
const IN = 0.5;
const OUT = 0.3;

/** Alineación de cada zona dentro del cuadro. */
const ALIGN: Record<MotionZone, { v: string; h: string; text: string }> = {
  tl: { v: "flex-start", h: "flex-start", text: "left" },
  t: { v: "flex-start", h: "center", text: "center" },
  tr: { v: "flex-start", h: "flex-end", text: "right" },
  l: { v: "center", h: "flex-start", text: "left" },
  c: { v: "center", h: "center", text: "center" },
  r: { v: "center", h: "flex-end", text: "right" },
  bl: { v: "flex-end", h: "flex-start", text: "left" },
  b: { v: "flex-end", h: "center", text: "center" },
  br: { v: "flex-end", h: "flex-end", text: "right" },
};

const imageSrc = (id: string) => `images/${escapeHtml(id)}`;

/** CSS de los motions. Las animaciones son solo CSS: el cuadro de cualquier segundo sale de data-start y las demoras. */
export function motionsCss(width: number, height: number, accent: string): string {
  const u = Math.min(width, height);
  const color = isHex(accent) ? accent : DEFAULT_ACCENT;
  const pad = Math.round(u * 0.07);
  return `
.sub { z-index: 9; }
.sil { z-index: 2; }
.mo { position: absolute; inset: 0; pointer-events: none; z-index: 4; font-family: "Segoe UI", "Helvetica Neue", Arial, sans-serif; --a: ${color}; }
.mo-behind { z-index: 1; }
.mo-x, .mo-zone { position: absolute; inset: 0; }
.mo-zone { display: flex; padding: ${pad}px; box-sizing: border-box; }
.mo-zone > div { display: flex; flex-direction: column; gap: ${px(u * 0.02)}; max-width: 100%; }
.mo-big { font-family: "Arial Black", "Segoe UI Black", Impact, "Helvetica Neue", sans-serif; font-weight: 900; text-transform: uppercase; line-height: .98; letter-spacing: -.01em; color: #fff; text-shadow: 0 ${px(u * 0.008)} ${px(u * 0.03)} rgba(0,0,0,.55); }
.mo-big .w { display: block; }
.mo-big .w:nth-child(even) { color: var(--a); }
.mo-side .si { font-weight: 800; color: #fff; background: rgba(8,10,14,.62); border-left: ${px(u * 0.012)} solid var(--a); padding: ${px(u * 0.014)} ${px(u * 0.03)}; border-radius: ${px(u * 0.012)}; width: fit-content; max-width: 100%; box-sizing: border-box; overflow-wrap: break-word; }
.mo-card .box { background: rgba(14,16,22,.92); border-top: ${px(u * 0.008)} solid var(--a); border-radius: ${px(u * 0.03)}; padding: ${px(u * 0.04)}; color: #fff; box-shadow: 0 ${px(u * 0.02)} ${px(u * 0.06)} rgba(0,0,0,.45); box-sizing: border-box; }
.mo-card h3, .mo-scene h2 { margin: 0 0 ${px(u * 0.02)}; overflow-wrap: break-word; }
.mo-card h3 { color: var(--a); font-weight: 900; }
.mo-card .it { display: flex; gap: ${px(u * 0.02)}; align-items: baseline; font-weight: 700; margin-top: ${px(u * 0.014)}; overflow-wrap: break-word; }
.mo-card .it::before { content: ""; flex: none; width: ${px(u * 0.022)}; height: ${px(u * 0.022)}; border-radius: 50%; background: var(--a); }
.mo-stat .v { color: var(--a); }
.mo-stat .l { font-weight: 800; text-transform: uppercase; letter-spacing: .08em; color: #fff; text-shadow: 0 ${px(u * 0.006)} ${px(u * 0.02)} rgba(0,0,0,.6); overflow-wrap: break-word; }
.mo-scene .bg { position: absolute; inset: 0; background: radial-gradient(120% 80% at 85% 10%, color-mix(in srgb, var(--a) 28%, #0b0d12) 0%, #0b0d12 60%); }
.mo-scene .bg::after { content: ""; position: absolute; left: ${pad}px; top: ${pad}px; width: ${px(u * 0.12)}; height: ${px(u * 0.012)}; background: var(--a); }
.mo-scene .k { color: var(--a); font-weight: 800; text-transform: uppercase; letter-spacing: .18em; overflow-wrap: break-word; }
.mo-scene h2 { color: #fff; }
.mo-scene .it { display: flex; gap: ${px(u * 0.025)}; align-items: center; color: #fff; font-weight: 700; margin-top: ${px(u * 0.022)}; overflow-wrap: break-word; }
.mo-scene .n { flex: none; display: grid; place-items: center; width: ${px(u * 0.07)}; height: ${px(u * 0.07)}; border-radius: 50%; background: var(--a); color: #0b0d12; font-weight: 900; }
.mo-img img { display: block; object-fit: contain; border-radius: ${px(u * 0.025)}; box-shadow: 0 ${px(u * 0.02)} ${px(u * 0.06)} rgba(0,0,0,.5); border: ${px(u * 0.008)} solid var(--a); background: #0b0d12; }
.mo-imgfull .bg { position: absolute; inset: 0; background: #0b0d12; }
.mo-imgfull .zone-img { position: absolute; inset: ${pad}px; display: grid; place-items: center; }
.mo-imgfull img { width: 100%; height: 100%; border: 0; box-shadow: none; background: none; }
video.cam { z-index: 5; width: auto; height: auto; inset: auto; border-radius: ${px(u * 0.03)}; border: ${px(u * 0.008)} solid ${color}; box-shadow: 0 ${px(u * 0.015)} ${px(u * 0.05)} rgba(0,0,0,.5); box-sizing: border-box; }
@keyframes mo-pop { from { opacity: 0; transform: translateY(${px(u * 0.04)}) scale(1.35); } to { opacity: 1; transform: none; } }
@keyframes mo-slide { from { opacity: 0; transform: translateX(var(--dx, -${px(u * 0.08)})); } to { opacity: 1; transform: none; } }
@keyframes mo-rise { from { opacity: 0; transform: translateY(${px(u * 0.05)}); } to { opacity: 1; transform: none; } }
@keyframes mo-zoom { from { opacity: 0; transform: scale(.55); } to { opacity: 1; transform: none; } }
@keyframes mo-out { from { opacity: 1; transform: none; } to { opacity: 0; transform: scale(.94); } }
`;
}

/** Cuánto esperar para que cada elemento entre, uno tras otro, sin pasar del momento en que el motion empieza a salir. */
const stagger = (i: number, len: number, first: number, step: number) =>
  Math.max(0, Math.min(first + i * step, len - OUT - 0.5));

const anim = (name: string, delay: number, dur = IN, ease = "cubic-bezier(.2,1.2,.4,1)") =>
  `animation:${name} ${sec(dur)}s ${ease} ${sec(delay)}s both`;

const clean = (s: string) => escapeHtml(s);

/**
 * La franja de la pantalla (en píxeles, de arriba abajo) donde se dibujan los subtítulos que coinciden con el motion:
 * alrededor de su posición vertical, con lo que ocupan dos líneas del look más grande. null si ninguno coincide.
 */
export function subtitleBand(
  edit: Pick<Edit, "subtitles">,
  m: Pick<Motion, "start" | "end">,
  height: number,
  u: number,
): Range | null {
  const { style, groups } = edit.subtitles;
  const near = groups.filter((g) => g.start < m.end && g.end > m.start);
  if (near.length === 0) return null;
  let [top, bottom] = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
  for (const g of near) {
    const look = { ...style, ...g.style };
    const y = Math.min(1, Math.max(0, Number(look.y) || 0)) * height;
    const half = u * (look.preset === "pop" ? 0.105 : 0.075) + u * 0.02;
    [top, bottom] = [Math.min(top, y - half), Math.max(bottom, y + half)];
  }
  return { start: top, end: bottom };
}

/**
 * Dónde puede ir el contenido de una zona sin pisar la franja de subtítulos: [arriba, abajo] en píxeles. Arriba y abajo
 * van al lado de la franja que les toca; el centro conserva su lugar y se achica de forma simétrica. Si la franja deja
 * muy poco sitio, no se aparta.
 */
export function zoneSpan(zone: MotionZone, band: Range | null, height: number, pad: number): [number, number] {
  const full: [number, number] = [pad, height - pad];
  if (!band) return full;
  const above: [number, number] = [pad, Math.min(full[1], band.start)];
  const below: [number, number] = [Math.max(pad, band.end), full[1]];
  const room = (r: [number, number]) => r[1] - r[0] >= height * 0.2;
  const [okAbove, okBelow] = [room(above), room(below)];
  if (!okAbove && !okBelow) return full;
  const r = zone[0] === "t" ? "t" : zone[0] === "b" ? "b" : "c"; // tl t tr / l c r / bl b br
  if (r === "t") return okAbove ? above : below;
  if (r === "b") return okBelow ? below : above;
  const mid = height / 2;
  if (band.start > mid && okAbove) {
    const half = Math.min(mid - pad, band.start - mid);
    return [mid - half, mid + half];
  }
  if (band.end < mid && okBelow) {
    const half = Math.min(mid - pad, mid - band.end);
    return [mid - half, mid + half];
  }
  // La franja cruza el centro: el lado con más sitio.
  return !okBelow || (okAbove && above[1] - above[0] >= below[1] - below[0]) ? above : below;
}

/** El contenido de un motion, ya en HTML. `len` es lo que dura en el video final. */
function body(m: Motion, len: number, width: number, height: number, band: Range | null): string {
  const u = Math.min(width, height);
  const portrait = height > width;
  const scale = SCALE[m.size] ?? 1;
  const { fields: f } = m;
  const align = ALIGN[m.zone] ?? ALIGN.c;
  const [top, bottom] = zoneSpan(m.zone, band, height, Math.round(u * 0.07));
  const zone = (inner: string) =>
    `<div class="mo-zone" style="align-items:${align.v};justify-content:${align.h};text-align:${align.text};padding-top:${Math.round(top)}px;padding-bottom:${Math.round(height - bottom)}px"><div style="align-items:${align.h}">${inner}</div></div>`;
  const fit = (chars: number, max: number, ratio: number, avail = width * 0.88) =>
    Math.round(Math.min(max, avail / Math.max(1, chars * ratio)));

  if (m.type === "title") {
    const words = f.title.split(/\s+/).filter(Boolean);
    const longest = Math.max(1, ...words.map((w) => w.length));
    const size = fit(longest, u * 0.2 * scale, 0.74);
    const spans = words
      .map((w, i) => `<span class="w" data-no-timeline style="${anim("mo-pop", i * 0.12)}">${clean(w)}</span>`)
      .join("");
    return zone(`<div class="mo-big" style="font-size:${size}px">${spans}</div>`);
  }
  if (m.type === "side") {
    const size = Math.round(u * 0.052 * scale);
    const dx = align.h === "flex-end" ? `${px(u * 0.08)}` : `-${px(u * 0.08)}`;
    const items = f.items
      .map(
        (t, i) =>
          `<div class="si" data-no-timeline style="font-size:${size}px;--dx:${dx};${anim("mo-slide", stagger(i, len, 0.1, 0.6))}">${clean(t)}</div>`,
      )
      .join("");
    return zone(
      `<div class="mo-side" style="gap:${px(u * 0.02)};max-width:${px(width * (portrait ? 0.78 : 0.46))}">${items}</div>`,
    );
  }
  if (m.type === "card") {
    const size = Math.round(u * 0.046 * scale);
    const items = f.items
      .map(
        (t, i) =>
          `<div class="it" data-no-timeline style="${anim("mo-rise", stagger(i, len, 0.45, 0.5))}">${clean(t)}</div>`,
      )
      .join("");
    const box = `<div class="box" data-no-timeline style="font-size:${size}px;width:${Math.round(width * (portrait ? 0.84 : 0.4) * Math.min(scale, 1.15))}px;${anim("mo-rise", 0)}"><h3 style="font-size:${Math.round(size * 1.3)}px">${clean(f.title)}</h3>${items}</div>`;
    return zone(`<div class="mo-card">${box}</div>`);
  }
  if (m.type === "stat") {
    const value = fit(f.value.length, u * 0.3 * scale, 0.7);
    return zone(
      `<div class="mo-stat" style="max-width:${px(width * 0.88)}"><div class="mo-big v" data-no-timeline style="font-size:${value}px;${anim("mo-zoom", 0)}">${clean(f.value)}</div><div class="l" data-no-timeline style="font-size:${Math.round(u * 0.05 * scale)}px;${anim("mo-rise", 0.25)}">${clean(f.label)}</div></div>`,
    );
  }
  if (m.type === "scene") {
    const size = Math.round(u * 0.05 * scale);
    const items = f.items
      .map(
        (t, i) =>
          `<div class="it" data-no-timeline style="font-size:${size}px;${anim("mo-rise", stagger(i, len, 0.8, 0.55))}"><span class="n" style="font-size:${size}px">${i + 1}</span><span>${clean(t)}</span></div>`,
      )
      .join("");
    const kicker = f.kicker
      ? `<div class="k" data-no-timeline style="font-size:${Math.round(u * 0.034 * scale)}px;${anim("mo-rise", 0.1)}">${clean(f.kicker)}</div>`
      : "";
    const title = fit(Math.max(...f.title.split(/\s+/).map((w) => w.length), 1), u * 0.1 * scale, 0.72, width * 0.84);
    const pad = Math.round(width * 0.09);
    return `<div class="bg"></div><div class="mo-zone" style="align-items:center;justify-content:flex-start;text-align:left;padding-left:${pad}px;padding-right:${pad}px"><div style="align-items:flex-start;max-width:${px(width * (portrait ? 0.82 : 0.76))}">${kicker}<h2 class="mo-big" data-no-timeline style="font-size:${title}px;text-transform:none;${anim("mo-pop", 0.2)}">${clean(f.title)}</h2>${items}</div></div>`;
  }
  // image
  const src = imageSrc(f.image);
  if (m.layer === "full")
    return `<div class="mo-imgfull" style="position:absolute;inset:0"><div class="bg"></div><div class="zone-img mo-img"><img data-no-timeline src="${src}" alt="" style="${anim("mo-zoom", 0.1)}"></div></div>`;
  const img = `<img data-no-timeline src="${src}" alt="" style="width:${Math.round(width * (portrait ? 0.84 : 0.5) * Math.min(scale, 1.15))}px;max-height:${Math.round(height * 0.5 * Math.min(scale, 1.2))}px;${anim("mo-zoom", 0)}">`;
  return zone(`<div class="mo-img">${img}</div>`);
}

/** Posición de la cámara en su recuadro, según la esquina. */
function camStyle(corner: Motion["fields"]["corner"], width: number, height: number): string {
  const [w, h] = [Math.round(width * 0.3), Math.round(height * 0.3)];
  const gap = Math.round(Math.min(width, height) * 0.05);
  const [v, hz] = [corner[0] === "t" ? "top" : "bottom", corner[1] === "l" ? "left" : "right"];
  return `${v}:${gap}px;${hz}:${gap}px;width:${w}px;height:${h}px`;
}

/**
 * Los motions en el tiempo final, y las siluetas que van encima de la persona. La posición sale de los cortes que
 * rigen ahora: uno cortado por completo no se dibuja y vuelve al restaurar el corte; uno cortado a medias se ve
 * por lo que queda.
 */
export function motionsHtml(edit: Edit, kept: Kept[], assets: Assets, file: string): string {
  const { width, height } = edit.format === "9:16" ? { width: 1080, height: 1920 } : { width: 1920, height: 1080 };
  let track = 10;
  const out: string[] = [];
  const windows: Range[][] = kept.map(() => []);
  const pos = `object-position:${sec(edit.crop * 100)}% ${sec(edit.crop * 100)}%`;
  shownMotions(edit).forEach((m, n) => {
    const [at, to] = [sourceToFinal(kept, m.start), sourceToFinal(kept, m.end)];
    const len = to - at;
    if (len < MIN_SHOWN) return;
    if (m.type === "image" && !assets.images.includes(m.fields.image)) return; // la imagen ya no existe
    const behind = isBehind(m, assets.mattes);
    // La silueta solo se pone mientras dura el motion y donde hay video conservado.
    if (behind)
      kept.forEach((k, i) => {
        const [a, b] = [Math.max(k.start, m.start), Math.min(k.end, m.end)];
        if (b > a) windows[i]?.push({ start: a, end: b });
      });
    const cls = `clip mo mo-${m.type}${m.type === "image" && m.layer === "full" ? " mo-imgfull" : ""}${behind ? " mo-behind" : ""}`;
    const exit = Math.min(OUT, len * 0.3);
    out.push(
      `<div id="m${n}" class="${cls}" data-start="${sec(at)}" data-duration="${sec(len)}" data-track-index="${track++}"><div class="mo-x" data-no-timeline style="${anim("mo-out", len - exit, exit, "ease-in")}">${body(m, len, width, height, subtitleBand(edit, m, height, Math.min(width, height)))}</div></div>`,
    );
    // Imagen a pantalla completa: la cámara baja a un recuadro. Es otra copia del video, sin sonido.
    if (m.type === "image" && m.layer === "full")
      kept.forEach((k, i) => {
        const [a, b] = [Math.max(k.start, m.start), Math.min(k.end, m.end)];
        if (b - a < 0.02) return;
        const start = k.at + (a - k.start);
        out.push(
          `<video id="m${n}c${i}" class="clip cam" src="${escapeHtml(file)}" data-start="${sec(start)}" data-duration="${sec(b - a)}" data-media-start="${sec(a)}" data-track-index="${track++}" muted playsinline style="${camStyle(m.fields.corner, width, height)};${pos};${anim("mo-zoom", 0, 0.35)}"></video>`,
        );
      });
  });
  // Siluetas: por cada tramo conservado, la unión de lo que piden los motions de atrás, con el archivo que lo cubre.
  const files = [...assets.mattes].sort((a, b) => a.start - b.start);
  kept.forEach((k, i) => {
    for (const w of mergeRanges(windows[i] ?? [])) {
      let cursor = w.start;
      while (cursor < w.end - 1e-3) {
        const m = files
          .filter((f) => f.start <= cursor + 1e-3 && f.end > cursor + 1e-3)
          .sort((a, b) => b.end - a.end)[0];
        if (!m) break;
        const end = Math.min(w.end, m.end);
        out.push(
          `<video id="sil${i}_${out.length}" class="clip sil" src="mattes/${escapeHtml(m.file)}" data-start="${sec(k.at + (cursor - k.start))}" data-duration="${sec(end - cursor)}" data-media-start="${sec(cursor - m.start)}" data-track-index="${track++}" muted playsinline style="${pos}"></video>`,
        );
        cursor = end;
      }
    }
  });
  return out.join("\n");
}
