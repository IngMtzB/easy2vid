import { expect, test } from "vitest";
import type { Edit } from "../shared/api.ts";
import { compositionHtml, outputFps } from "../shared/composition.ts";

const edit: Edit = {
  version: 1,
  revision: 1,
  createdAt: "2026-01-01T00:00:00.000Z",
  source: { file: "original.mp4", name: "clip.mp4", duration: 12.5, width: 720, height: 1280, fps: 30 },
  format: "9:16",
};

test("la composición dura lo mismo que el original y usa el tamaño del formato", () => {
  const html = compositionHtml(edit);
  expect(html).toMatch(
    /id="root"[^>]* data-no-timeline [^>]*data-width="1080" data-height="1920" data-duration="12.5" data-fps="30"/,
  );
  expect(compositionHtml({ ...edit, format: "16:9" })).toContain('data-width="1920" data-height="1080"');
});

test("el video va en silencio y su sonido en un clip aparte con los mismos tiempos", () => {
  const html = compositionHtml(edit);
  const times = 'src="original.mp4" data-start="0" data-duration="12.5" data-media-start="0"';
  expect(html.match(/<video[^>]*>/)?.[0]).toContain(times);
  expect(html.match(/<video[^>]*>/)?.[0]).toContain(" muted ");
  expect(html.match(/<audio[^>]*>/)?.[0]).toContain(times);
});

test("un nombre de archivo raro no rompe el HTML", () => {
  const html = compositionHtml({ ...edit, source: { ...edit.source, file: '"><script>x</script>&.mp4' } });
  expect(html).not.toContain("<script>");
  expect(html).toContain("&quot;&gt;&lt;script&gt;x&lt;/script&gt;&amp;.mp4");
});

test("la velocidad de salida es la estándar más cercana", () => {
  expect([23.976, 25, 29.87, 30.02, 59.94, 120, 12].map(outputFps)).toEqual([
    "24000/1001",
    "25",
    "30000/1001",
    "30",
    "60000/1001",
    "60",
    "24000/1001",
  ]);
});
