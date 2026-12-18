# linea-de-tiempo

A user sees the original from end to end with what is kept, cut and restored, corrects any cut by moving its edges, undoes a change, and finds the work again after reloading.

## Sub-features

- `linea-de-tiempo-rangos` draws kept, cut and restored ranges with different treatments, plus the words, the subtitles and the motions.
- `linea-de-tiempo-cortos` selects a cut shorter than 1 s and drags its edges.
- `linea-de-tiempo-bordes` moves a cut's edges with the mouse or the keyboard.
- `linea-de-tiempo-restaurar` restores a cut and cuts by hand.
- `linea-de-tiempo-deshacer` undoes the last change and survives a reload.
- `linea-de-tiempo-zoom` zooms down to single words and follows the playhead.

## How to get to it (user POV)

- Below the preview, the region `Línea de tiempo`. Choose a cut block to select it: its two edges appear.
- `Deshacer` is in the bar above the preview.

## Driving it with Playwright

Preconditions:

- The clip imported, transcribed and with `Detectar silencios` done, as in [cortes](./cortes.md).

- **Ranges.** The legend lists `Se conserva` (solid), `Cortado` (hatched) and `Restaurado` (dotted outline). Each cut block is a button named like `Silencios 0:08.0 – 0:09.2, Cortado`.
- **Restore.** Untick that cut in the tab `Cortes`: the block's name ends in `Restaurado`, the preview's total grows by its length, and the preview keeps the old picture (and keeps playing, if it was playing) until the new one can show the same moment, then swaps: no blurred card with a logo, no stop longer than about 0.3 s. Sample screenshots or pixels over the first second after the edit, not only the DOM. If the new one cannot load, a note says the preview shows the previous version.
- **Reason.** After moving the edge of a `Silencios` cut, its reason (`Pausa de N s`) shows the new length.
- **Edge by keyboard.** Select a cut block, focus the slider `Inicio del corte` and press `ArrowRight` three times: the value rises 0.3 s. Shift+Arrow moves 1 s. The change is saved half a second after the last key, and the cut list shows the new time.
- **Edge by mouse.** Drag the edge handle (the slider `Final del corte`) with `browser_drag` or mouse down, move, mouse up: the end of the cut changes by the distance divided by the pixels per second and it is saved when you release (the cut list shows the new time, `Deshacer` is enabled). Dragging it back to where it started saves nothing.
- **Short cut.** Move the preview to 0:20, `Cortar desde aquí`, select it and drag its end handle (`Final del corte`) to make it about 0.2 s (at the default zoom that is a block of about 12 px). Choose the block: it is selected (`aria-pressed`), and the two handles appear **beside** it, not over it, so the block can still be pressed again to deselect and each handle can be grabbed and dragged (`browser_drag` with the handle as start; the end changes by the distance divided by the pixels per second and is saved on release). Do the same with a cut of 0.1 s, down to the minimum of 0.05 s.
- **Motions row.** Every motion is a block in the last row, named `Motion en 0:05.0: Título gigante` (see [motions](./motions.md)); choosing one opens the tab `Motions` on it.
- **Stale preview.** Block the preview's request for a new composition (for example with a route that never answers `/api/videos/<id>/composition/?r=<n>`) and change anything: the note `La vista previa no se pudo actualizar y muestra la versión anterior.` with `Reintentar` appears within 10 s, and the old picture keeps playing.
- **Manual cut.** Move the preview to 0:20 and choose `Cortar desde aquí`: a `Manuales` cut of 1 s starts there. Select it and `Quitar este corte` removes it.
- **Undo.** Choose `Deshacer`: the last change is reverted in the cut list and the preview.
- **Reload.** Run `location.reload()` through `browser_evaluate`. The cuts, the edge positions and the subtitles are the same and `Deshacer` is still enabled; it reverts one more change.
- **Zoom.** Raise `Zoom`: words appear as labelled chips and the playhead stays in view while playing.

## Gotchas

- Navigating to the same hash URL does not reload the page; use `location.reload()`.
- Only the selected cut shows (and tabs to) its handles, which sit outside the block (10 px each, a few px apart from it).
- Every committed change adds one undo step, kept on disk up to 50.
- A change made from an older read gets a 409: an alert says `El video cambió mientras lo editabas...` and the new version is loaded.
