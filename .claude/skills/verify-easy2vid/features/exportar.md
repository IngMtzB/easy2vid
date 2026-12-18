# exportar

A user exports the edit to an MP4 in the size the platforms expect, vertical or horizontal, with the cuts applied and the subtitles burned in, follows the progress and downloads it.

## Sub-features

- `exportar-mp4` creates the file with picture, sound and subtitles.
- `exportar-formato` chooses `Vertical 9:16` or `Horizontal 16:9` and moves the framing.
- `exportar-progreso` shows the progress, also after a reload.
- `exportar-descarga` offers the finished file and warns when it is older than the edit.

## How to get to it (user POV)

- Open the tab `Exportar` of the right panel.
- Choose a format under `Formato del video`, then `Exportar MP4`. After a first export, `Exportar de nuevo`.

## Driving it with Playwright

Preconditions:

- A project with `fixtures/sintetico.mp4` imported, transcribed and with silences detected, as in [cortes](./cortes.md), and one subtitle edited as in [subtitulos](./subtitulos.md).

- **Format.** `Formato del video` offers `Vertical 9:16` (selected for the fixture) and `Horizontal 16:9`. The panel shows `MP4 9:16` and `1080 × 1920`. Choosing the other one marks it at once and shows `MP4 16:9` and `1920 × 1080`, and the preview changes shape.
- **Framing.** With `Horizontal 16:9` the slider `Encuadre` is enabled and says `Mueve el encuadre hacia arriba o hacia abajo.`; move it to the start and the picture shows the top of the vertical clip. With `Vertical 9:16` it is disabled.
- **Export.** Choose `Exportar MP4`. A progress bar named `Exportando` advances.
- **Reload.** Run `location.reload()` through `browser_evaluate` while it runs. The progress is still there.
- **Finish.** Wait for `Descargar MP4`. It took about a minute for the 29 s result with 27 subtitles on the machine this was written on.
- **Measure.** Run `verify.mjs probe` on the video's `export.mp4` in the data folder, once per format. It is H.264 at 1080x1920 or 1920x1080 with an AAC track, and its duration is within 0.1 s of the preview's total (`Duración final` in `Cortes`).
- **Size.** The file is about 12 Mbps at most (the old default gave 35 Mbps): 22 s weigh around 30 MB.
- **Compare.** Extract a frame at the middle of the edited subtitle (`ffmpeg -ss <t> -i export.mp4 -frames:v 1 frame.png` with the binary of `ffmpeg-static`): the subtitle has the edited text, its look and the highlighted word.
- **Stale.** Change anything after exporting: the panel says `El MP4 listo es de una versión anterior de la edición. Expórtalo de nuevo.`

## Gotchas

- The percentage stays still while the render prepares (30 seconds at 0 % or 25 % is normal) and then advances.
- One heavy job at a time: transcribing, cutting and exporting wait for each other, and a second export shows `En espera de otro trabajo`.
- The first export on a machine can download a headless Chrome, which takes longer.
- The fixture has no color tags, so its greens shift a little in the MP4. A normally tagged video keeps its colors.
- The format radios are disabled while an export runs.
