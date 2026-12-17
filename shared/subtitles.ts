import { type Edit, SUBTITLE_PRESETS, type SubtitlePreset } from "./api.ts";
import { type Kept, sourceToFinal } from "./timeline.ts";

const ENTITIES: Record<string, string> = { "&": "&amp;", '"': "&quot;", "'": "&#39;", "<": "&lt;", ">": "&gt;" };
/** Todo texto de la persona o de la transcripción pasa por aquí antes de llegar al HTML. */
export const escapeHtml = (value: string): string => value.replace(/[&"'<>]/g, (c) => ENTITIES[c] ?? c);

const sec = (n: number) => String(Math.round(n * 10000) / 10000);
const MIN_SHOWN = 0.05;

/**
 * Las líneas en el tiempo final. La posición sale de los cortes que rigen ahora, nunca se guarda:
 * restaurar un corte mueve las líneas junto con el audio al que pertenecen.
 *
 * La palabra activa no es una animación: es una copia de la línea, de la misma medida, que solo muestra esa palabra
 * y que existe únicamente mientras se dice (data-start y data-duration). Cada animación CSS se evalúa en cada cuadro
 * de la exportación y con ~100 palabras triplicaban el tiempo del render.
 */
export function subtitlesHtml(edit: Edit, kept: Kept[]): string {
  const { groups, style } = edit.subtitles;
  return groups
    .map((group, n) => {
      const at = sourceToFinal(kept, group.start);
      const len = sourceToFinal(kept, group.end) - at;
      const words = group.words
        .map((w) => ({ text: escapeHtml(w.text), from: sourceToFinal(kept, w.start), to: sourceToFinal(kept, w.end) }))
        .filter((w) => w.to - w.from > 0.001); // una palabra que cayó entera en un corte ya no se dice
      if (len < MIN_SHOWN || words.length === 0) return "";
      const look = { ...style, ...group.style };
      const preset: SubtitlePreset = SUBTITLE_PRESETS.includes(look.preset) ? look.preset : "clean";
      const y = Math.min(1, Math.max(0, Number(look.y) || 0));
      const place = `class="clip sub sub-${preset}`;
      const where = `data-track-index="2" style="top:${sec(y * 100)}%"`;
      const base = `<div id="s${n}" ${place}" data-start="${sec(at)}" data-duration="${sec(len)}" ${where}><p>${words.map((w) => w.text).join(" ")}</p></div>`;
      const lit = words.map((active, k) => {
        const line = words.map((w, i) => `<span${i === k ? ' class="on"' : ""}>${w.text}</span>`).join(" ");
        return `<div id="s${n}w${k}" ${place} hl" data-start="${sec(active.from)}" data-duration="${sec(active.to - active.from)}" ${where}><p>${line}</p></div>`;
      });
      return [base, ...lit].join("\n");
    })
    .filter(Boolean)
    .join("\n");
}

/** CSS de las tres apariencias. Sin animaciones: el cuadro de cualquier segundo sale de data-start y data-duration. */
export function subtitlesCss(width: number, height: number): string {
  const size = Math.round(Math.min(width, height) * 0.058);
  return `
.sub { position: absolute; left: 5%; right: 5%; transform: translateY(-50%); text-align: center; pointer-events: none; font-family: "Segoe UI", "Helvetica Neue", Arial, sans-serif; font-size: ${size}px; line-height: 1.25; }
.sub p { margin: 0; }
.hl span { visibility: hidden; display: inline-block; }
.hl span.on { visibility: visible; }
.sub-clean { font-weight: 800; color: #fff; -webkit-text-stroke: ${Math.max(2, Math.round(size * 0.07))}px #000; paint-order: stroke fill; text-shadow: 0 2px ${Math.round(size * 0.25)}px rgba(0,0,0,.85); }
.sub-clean.hl span.on { color: #ffe14d; transform: scale(1.08); }
.sub-box { font-weight: 700; color: #fff; }
.sub-box p { display: inline-block; padding: ${Math.round(size * 0.22)}px ${Math.round(size * 0.4)}px; background: rgba(10,10,12,.78); border-radius: ${Math.round(size * 0.3)}px; }
.sub-box.hl p { background: none; }
.sub-box span { padding: 0 ${Math.round(size * 0.12)}px; border-radius: ${Math.round(size * 0.14)}px; }
.sub-box.hl span.on { color: #0c1f16; background: #74c69d; }
.sub-pop { font-size: ${Math.round(size * 1.2)}px; font-weight: 900; text-transform: uppercase; letter-spacing: .01em; color: #fff; -webkit-text-stroke: ${Math.round(size * 0.22)}px #000; paint-order: stroke fill; }
.sub-pop span { display: inline-block; }
.sub-pop.hl span.on { color: #39ff88; transform: translateY(-${Math.round(size * 0.1)}px) scale(1.16); }
`;
}
