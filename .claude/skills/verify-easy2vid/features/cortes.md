# cortes

A user removes the pauses of a recording with one switch and adjusts how much pause is left. Nothing touches the original file.

## Sub-features

- `cortes-silencios` detects the pauses from the audio and marks them as cuts.
- `cortes-interruptor` turns a type of cut, or a single cut, on and off.
- `cortes-margen` changes the minimum pause and the margin that is kept.
- `cortes-duracion` shows the final duration.

## How to get to it (user POV)

- Open the tab `Cortes` of the right panel and choose `Detectar silencios`.
- `Crear primera edición` does it after transcribing.

## Driving it with Playwright

Preconditions:

- A project with the clip imported and transcribed, as in [transcripcion](./transcripcion.md). The agent is not needed.

- **Detect.** Choose `Detectar silencios`. The text `Duración final 0:33 de 0:37` appears (37.667 s minus the five pauses of 0.5 s or more, 5.9 s in all, minus 0.3 s of margin for each).
- **List.** `Silencios (5)` is a checkbox and the list shows five cuts with the reason `Pausa de 0,6 s`, `Pausa de 1,5 s`, `Pausa de 0,6 s`, `Pausa de 2 s`, `Pausa de 1,2 s`. Their times match the `silence` segments of `fixtures/sintetico.json` shortened by `Margen (s)` (0.15) on each side.
- **Switch.** Untick `Silencios (5)`. The final duration returns to `0:37`, the cuts stay listed with a dashed border, and the preview's total is `0:37`. Tick it again: it drops again.
- **One cut.** This is the control that toggles a cut: the checkbox of a single cut in the list of the tab `Cortes` (named `Cortar Silencios de 0:08.0 a 0:09.2`; the block in the timeline only selects it). Untick it: its duration comes back, the others stay.
- **Margin.** Set `Margen (s)` to `0.4` and press Enter. The two pauses of 0.6 s stop being cut (they are shorter than the two margins) and the final duration grows to about `0:35`. `Pausa mínima (s)` at `1` leaves only the pauses of 1 s or more.
- **Original.** `original.mp4` in the video folder has the same SHA-256 as the fixture after every step.

## Gotchas

- Number fields save on Enter or when they lose focus, not on each key.
- The margin and the minimum pause work on pauses already measured, so they apply instantly, without detecting again.
- Detecting again replaces only the silence cuts the person did not touch.
