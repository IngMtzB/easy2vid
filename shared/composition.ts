import type { Edit, Format } from "./api.ts";
import { editKept, finalDuration } from "./timeline.ts";

export const OUTPUT_SIZE: Record<Format, { width: number; height: number }> = {
  "9:16": { width: 1080, height: 1920 },
  "16:9": { width: 1920, height: 1080 },
};

const FRAME_RATES = ["24000/1001", "24", "25", "30000/1001", "30", "50", "60000/1001", "60"];

/** Los celulares graban a velocidad variable (29.87, 30.02): se exporta a la velocidad estándar más cercana. */
export function outputFps(sourceFps: number): string {
  const off = (rate: string) => {
    const [n = 0, d = 1] = rate.split("/").map(Number);
    return Math.abs(n / d - sourceFps);
  };
  return FRAME_RATES.reduce((best, rate) => (off(rate) < off(best) ? rate : best));
}

const ENTITIES: Record<string, string> = { "&": "&amp;", '"': "&quot;", "<": "&lt;", ">": "&gt;" };
const attr = (value: string) => value.replace(/[&"<>]/g, (c) => ENTITIES[c] ?? c);
const sec = (n: number) => String(Math.round(n * 10000) / 10000);
/** Un clic en cada unión de dos tramos se evita con una caída y subida de volumen muy cortas. */
const FADE = 0.012;

/** Convierte edit.json en la composición de HyperFrames. La usan igual la vista previa y la exportación. */
export function compositionHtml(edit: Edit): string {
  const { source, format } = edit;
  const { width, height } = OUTPUT_SIZE[format];
  const kept = editKept(edit);
  const duration = Math.max(finalDuration(kept), 0.1);
  const file = attr(source.file);
  // Cada tramo que se conserva es un clip de video con su propio clip de audio.
  const clips = kept
    .map((k, i) => {
      const len = k.end - k.start;
      const times = `src="${file}" data-start="${sec(k.at)}" data-duration="${sec(len)}" data-media-start="${sec(k.start)}"`;
      const fade = sec(Math.min(FADE, len / 2));
      return `<video id="v${i}" class="clip" ${times} data-track-index="0" muted playsinline></video>
<audio id="a${i}" ${times} data-track-index="1" data-fade-in="${fade}" data-fade-out="${fade}"></audio>`;
    })
    .join("\n");
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
body { margin: 0; background: #000; }
#root { position: relative; width: ${width}px; height: ${height}px; overflow: hidden; background: #000; }
video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
</style>
</head>
<body>
<div id="root" data-composition-id="main" data-no-timeline data-start="0" data-width="${width}" data-height="${height}" data-duration="${sec(duration)}" data-fps="${outputFps(source.fps)}">
${clips}
</div>
</body>
</html>
`;
}
