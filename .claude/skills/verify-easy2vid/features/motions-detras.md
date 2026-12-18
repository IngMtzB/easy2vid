# motions-detras

A user puts a motion behind the person: the text is hidden where the person is. The silhouette is computed locally in the background and, until it is ready, the motion is shown in front with a notice.

## Sub-features

- `motions-detras-aviso` shows the motion in front with a notice while the silhouette is computed.
- `motions-detras-silueta` covers the motion with the person once it is ready.
- `motions-detras-frente` switches the motion to the front without computing anything.
- `motions-detras-reutilizar` reuses a computed silhouette and computes only what a moved motion lacks.

## How to get to it (user POV)

- In the tab `Motions`, select a `Título gigante` (or `Texto lateral`, `Dato`) and press `Detrás de la persona` under `Capa`.

## Driving it with Playwright

Preconditions:

- A new project with **`fixtures/persona.mp4`** (two people on a bridge, 1280x720, 4 s, from _Tears of Steel_, CC BY 3.0). The synthetic clip has no person, so it cannot prove this.
- `Idioma` set to `Español`; the first silhouette also downloads the local model if it is missing (about 170 MB, once).

- **Add.** In `Motions` choose `Título gigante`, seek to 0.4 (see [motions](./motions.md)), `Agregar motion`, set `Final (s)` to `3.5`. Seek to 1.5: `TU TÍTULO` is drawn over the people.
- **Behind, waiting.** Press `Detrás de la persona`. A notice says `1 motion detrás de la persona se ve al frente mientras se calcula su silueta. Puede tardar un rato.` and a progress bar says `Calculando la silueta de la persona` (after about a second; before it, `En espera de otro trabajo` can show). The title is still drawn in front of the people.
- **Ready.** Wait about 20 s for the notice to go (poll `browser_snapshot`; `browser_wait_for` gives up after 5 s). The preview reloads by itself. Seek to 1.5 and take a screenshot: the title is hidden where the two people are, with a clean edge (the arm and the railing cut through the letters) and visible between them.
- **Front.** Press `Frente`: the title is over the people again and no progress bar appears (nothing is computed). Pressing `Detrás de la persona` again is instant: the silhouette is reused.
- **Moved.** Set `Final (s)` beyond the computed stretch (the video has 4 s, the stretch is the motion plus 0.5 s each side, so use a longer clip or a later `Inicio (s)` first): only the missing part is computed.
- **Stored.** `<video>/mattes/index.json` lists each silhouette (`file`, `start`, `end` in the original's clock) next to `<id>.webm`. None of it is in `edit.json` or its history: `Deshacer` does not touch it.
- **Failure.** If the model cannot run, the job shows `No se pudo calcular la silueta de la persona. Los motions de atrás se ven al frente.` and the edit is unchanged.

## Gotchas

- It is slow: about 6.5 frames per second on the CPU (15 s for the 4 s clip).
- One heavy job at a time: a silhouette waits for a running export and the other way round.
- Only people are cut out.
- The silhouette is a second video above the motion with the same framing as the picture, in sync across cuts.
