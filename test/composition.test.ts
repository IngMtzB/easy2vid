import { expect, test } from "vitest";
import { newEdit } from "../server/model.ts";
import type { Cut, Edit } from "../shared/api.ts";
import { compositionHtml, freeAxis, outputFps } from "../shared/composition.ts";

const edit: Edit = newEdit(
  { file: "original.mp4", name: "clip.mp4", duration: 12.5, width: 720, height: 1280, fps: 30 },
  "9:16",
);
const cut = (start: number, end: number, extra: Partial<Cut> = {}): Cut => ({
  id: `c${start}`,
  type: "silence",
  start,
  end,
  reason: "",
  on: true,
  edited: false,
  ...extra,
});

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

test("cada tramo conservado es un clip de video con su audio, y la duración resta lo cortado", () => {
  const html = compositionHtml({ ...edit, cuts: [cut(2, 4), cut(8, 9)] });
  const videos = [
    ...html.matchAll(/<video[^>]*data-start="([\d.]+)" data-duration="([\d.]+)" data-media-start="([\d.]+)"/g),
  ].map((m) => m.slice(1).map(Number));
  expect(videos).toEqual([
    [0, 2, 0],
    [2, 4, 4],
    [6, 3.5, 9],
  ]);
  expect(html.match(/<audio/g)).toHaveLength(3);
  expect(html).toContain('data-duration="9.5" data-fps');
});

test("un corte apagado, o de un tipo apagado, no cambia nada", () => {
  const off = compositionHtml({ ...edit, cuts: [cut(2, 4, { on: false })] });
  const typeOff = compositionHtml({ ...edit, cuts: [cut(2, 4)], cutTypes: { ...edit.cutTypes, silence: false } });
  expect(off).toBe(compositionHtml(edit));
  expect(typeOff).toBe(compositionHtml(edit));
});

test("las uniones llevan una caída corta de volumen para que no suene un clic", () => {
  const audio = compositionHtml({ ...edit, cuts: [cut(2, 4)] }).match(/<audio[^>]*>/)?.[0];
  expect(audio).toContain('data-fade-in="0.012" data-fade-out="0.012"');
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

test("el recorte se mueve a lo largo del eje libre y el formato cubre el cuadro", () => {
  const tall = compositionHtml({ ...edit, format: "16:9", crop: 0.25 });
  expect(tall).toContain("object-fit: cover; object-position: 25% 25%");
  expect(tall).toContain('data-width="1920" data-height="1080"');
  expect(compositionHtml(edit)).toContain("object-position: 50% 50%");
});

test("freeAxis dice por dónde sobra imagen", () => {
  expect(freeAxis({ source: edit.source, format: "16:9" })).toBe("y"); // vertical dentro de un cuadro horizontal
  expect(freeAxis({ source: edit.source, format: "9:16" })).toBeNull();
  expect(freeAxis({ source: { ...edit.source, width: 1920, height: 1080 }, format: "9:16" })).toBe("x");
});
