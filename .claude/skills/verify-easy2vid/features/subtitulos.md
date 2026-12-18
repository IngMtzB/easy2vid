# subtitulos

A user reads the subtitles that came from the transcript, with the spoken word highlighted, and edits their text, times, position and look, for one subtitle or for all.

## Sub-features

- `subtitulos-palabra-activa` highlights the spoken word in the preview.
- `subtitulos-texto` edits the text of one subtitle.
- `subtitulos-tiempos` edits its start and end.
- `subtitulos-posicion` places it at the top, middle or bottom with a fine adjustment.
- `subtitulos-estilo` chooses one of three looks for all subtitles or for one.
- `subtitulos-sincronia` keeps subtitles in sync when a cut is restored.

## How to get to it (user POV)

- Open the tab `Subtítulos` of the right panel, or choose a subtitle block in the row at the bottom of the `Línea de tiempo`.

## Driving it with Playwright

Preconditions:

- The clip imported and transcribed, as in [transcripcion](./transcripcion.md). The list `Subtítulos` (and the row in the `Línea de tiempo`) has **27** lines right after transcribing and also after `Detectar silencios` (checked: the silences do not change the grouping). Cuts from the agent (`Buscar con el agente`, `Crear primera edición`) remove the lines they cut, so the number drops (22 in one run with Claude; the agent's answer varies, and an earlier dry run saw 26): count after a transcription alone, never after the agent, when a number is the claim.

- **Active word.** Play the preview and take screenshots: the word being said has another color or a filled background, and the next one takes it over.
- **Pick.** Choose a subtitle in the list (`Subtítulo en 0:04.5: hoy te cuento tres cosas`) or in the timeline's subtitle row. The preview jumps to a moment where it is visible (the text is on screen) and `Subtítulo elegido` shows its fields.
- **Text.** Write `TEXTO EDITADO AQUI` in `Texto del subtítulo` and leave the field (Tab). The preview shows the new text.
- **Times.** Change `Inicio (s)` and `Final (s)`: the subtitle appears and disappears at exactly those moments: a subtitle you edited shows from `Inicio` to `Final`, so shortening `Final` hides it at once (the words are fitted inside the window, not saved squeezed); an automatic one lasts until its last word ends. Put `Inicio` after the last word and then back: the subtitle is always there, and the word times in `edit.json` do not change.
- **Active word.** One piece at a time: no ghost letters under the lit word, the line does not move or widen between words, and the word stays lit until the next one starts (it only goes out over a real pause).
- **Cuts and breaths.** Cut a part in the middle of a sentence (`Cortar desde aquí`): no subtitle crosses the cut, each one stays about a second, and none ends in `de`, `que`, `y`, `un` unless a cut, a pause or a full next line forces it. Restore the cut and its words are back.
- **Delete.** Each line stores which words it covers (`cover`, from word starts, separate from its start/end window). Change a line's start/end, then change a cut: no word shows twice. Remove a subtitle, then change a cut, run `Detectar silencios` or transcribe again: it does not come back, and the next line keeps its words even if its first word starts before the removed line's end (`subtitles.removed` stores the coverage). `Deshacer` brings back the subtitle and clears the mark. When something is deleted the Subtitles tab shows `Restaurar subtítulos quitados` (undoable); with every line deleted the tab says so instead of "no subtitles yet".
- **Reload.** Reloading the page keeps the selected project and video (`#/projects/<id>/videos/<id>`).
- **Position.** Choose `Centro` in the selected subtitle's group, then drag `Ajuste fino de la posición`: the text moves in the picture.
- **Look.** In `Apariencia de todos los subtítulos` choose `Caja`, `Impacto` and `Limpio`: the three differ in the screenshot (white outlined, dark box with a green active word, big uppercase). In the selected subtitle's look choose a different one, and `Como todos` returns it to the common one.
- **Sync.** With silences detected and the edit above in the preview, untick one silence cut earlier in the video: every subtitle moves later by exactly the restored length and still matches its audio.
- **Stored.** `edit.json` has the text in `subtitles.groups[].words`, times in the original's clock and `style` only on the edited one.

## Gotchas

- Text and sliders save after a short pause or when the field loses focus.
- A subtitle edited by hand is kept when the transcript is made again.
- Subtitle times are the original's clock; the preview shows final time, which is shorter when cuts apply.
