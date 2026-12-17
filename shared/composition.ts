import type { Edit, Format } from "./api.ts";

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

/** Convierte edit.json en la composición de HyperFrames. La usan igual la vista previa y la exportación. */
export function compositionHtml({ source, format }: Edit): string {
  const { width, height } = OUTPUT_SIZE[format];
  const clip = `src="${attr(source.file)}" data-start="0" data-duration="${source.duration}" data-media-start="0"`;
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
<div id="root" data-composition-id="main" data-no-timeline data-start="0" data-width="${width}" data-height="${height}" data-duration="${source.duration}" data-fps="${outputFps(source.fps)}">
<video id="video" class="clip" ${clip} data-track-index="0" muted playsinline></video>
<audio id="audio" ${clip} data-track-index="1"></audio>
</div>
</body>
</html>
`;
}
