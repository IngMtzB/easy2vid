# importar

A user creates a project and brings in a recorded video. The original is copied and never modified. A file that cannot be edited is refused with the reason.

## Sub-features

- `importar-proyecto` creates a project and opens it.
- `importar-video` copies a video and selects it.
- `importar-error` refuses a file that is not a video, has no audio or lasts more than 10 minutes.
- `importar-persistencia` keeps projects and videos after a reload.

## How to get to it (user POV)

- On the project list, fill `Nombre del proyecto` and choose `Crear proyecto`.
- Inside a project, choose `Importar video`. An empty project shows the same button in the center.

## Driving it with Playwright

Preconditions:

- The baseline of the feature map.

- **Create.** Fill `Nombre del proyecto` with `Prueba` and choose `Crear proyecto`. The heading `Prueba` and the text `Este proyecto no tiene videos` appear.
- **Import.** Choose `Importar video` and upload `fixtures/sintetico.mp4`. `Videos` lists `sintetico.mp4` with `0:37 · 9:16`, and `Original` shows `720 × 1280` and `30`.
- **Stored.** The video's `edit.json` has `duration` 37.667 and `format` `9:16`. `original.mp4` has the same SHA-256 as the fixture.
- **Error.** Import `package.json`. An alert says `No se pudo leer el archivo como video. Prueba con otro MP4 o MOV.` and the list does not change.
- **Reload.** Reload the page. The project and its video are still there.

## Gotchas

- The file input is hidden. Choose the button and answer the file dialog.
- The dialog filters by video type. The upload tool can still pass `package.json`.
