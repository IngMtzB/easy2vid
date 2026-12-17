# exportar

A user exports the edit to an MP4 in the size the platforms expect, follows the progress and downloads it.

## Sub-features

- `exportar-mp4` creates the file with picture and sound.
- `exportar-progreso` shows the progress, also after a reload.
- `exportar-descarga` offers the finished file.

## How to get to it (user POV)

- Open a project with a video and choose `Exportar MP4` in the `Exportar` panel.
- After a first export, choose `Exportar de nuevo`.

## Driving it with Playwright

Preconditions:

- A project with `fixtures/sintetico.mp4` imported, as in [importar](./importar.md).

- **Export.** The panel shows `MP4 9:16` and `1080 × 1920`. Choose `Exportar MP4`. A progress bar named `Exportando` advances.
- **Reload.** Reload the page while it runs. The progress is still there.
- **Finish.** Wait for `Descargar MP4`. It took about a minute on the PC where this was written.
- **Measure.** Run `verify.mjs probe` on the video's `export.mp4` in the data folder. It is H.264 at 1080x1920 with an AAC track, and its duration is within 0.1 s of the source.
- **Compare.** Jump the preview to second 20 and compare with a frame of the MP4 at second 20. Both show `20.0`.

## Gotchas

- The percentage stays still while the render prepares (30 seconds at 0 % or 25 % is normal) and then advances.
- One export runs at a time. A second one shows `En espera de otra exportación`.
- The first export on a machine can download a headless Chrome, which takes longer.
- The fixture has no color tags, so its greens shift a little in the MP4. A normally tagged video keeps its colors.
