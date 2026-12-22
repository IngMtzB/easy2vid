# motions

A user adds on-screen graphics to the edit (giant titles, side texts, cards, stats and full scenes), changes their text, times, zone, size, layer and the accent colour, turns them on and off, and sees them animated in the preview and in the timeline. They follow the cuts like subtitles do.

## Sub-features

- `motions-agregar` adds a motion of one of the six types at the preview's position.
- `motions-tipos` shows `Título gigante`, `Texto lateral`, `Tarjeta`, `Dato` and `Escena completa` with their own fields.
- `motions-edicion` changes text, `Inicio (s)`, `Final (s)`, `Zona`, `Tamaño`, `Capa` and `Color de acento`.
- `motions-interruptores` turns one motion, or all of them (`Mostrar motions`), off.
- `motions-cortes` keeps each motion with what is said when a cut is restored.
- `motions-linea-de-tiempo` shows each motion in the timeline's last row and picks it from there.
- `motions-deshacer` undoes a change and survives a reload.

## How to get to it (user POV)

- Open the tab `Motions` of the right panel. Under `Tipo de motion` choose the type and press `Agregar motion`: the motion starts where the preview is and lasts 3 s (4 s for a scene), and `Motion elegido: <tipo>` shows its fields.
- Or choose a block of the row at the bottom of `Línea de tiempo` (`Motion en 0:05.0: Título gigante`): the panel opens on it and the preview jumps to a moment where it is shown.

## Driving it with Playwright

Preconditions:

- A project with `fixtures/sintetico.mp4` imported. Nothing else is needed.
- The language: a fresh browser starts in English. Set `Idioma` (`Language`) in the header to `Español` first.

To put the preview at an exact time, use `browser_evaluate` on the slider `Posición` (the position is in the final video's seconds):

```js
() => {
  const el = document.querySelector('input[aria-label="Posición"]');
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, "5");
  el.dispatchEvent(new Event("input", { bubbles: true }));
};
```

- **Title.** Seek to 5, choose `Agregar motion` with `Título gigante`: the field `Texto` has `Tu título`. Seek to 5.9: the preview shows `TU` in white and `TÍTULO` in the accent colour (amber), large and centred, over the clip. Seek to 9: it is gone. `Inicio (s)` says `5` and `Final (s)` `8`.
- **Scene.** Choose `Escena completa` and add it at 21: it covers the whole picture with a dark background (the clip's own big time digits vanish), shows `Capítulo 1`, `Tu título`-style text and three numbered steps that enter one after another, and the audio keeps going (the `Silenciar` button is unchanged and the sound plays under it).
- **Switch.** Untick `Mostrar Título gigante en 0:05.0` in the list: the preview no longer shows it. Tick it again and it returns. `Mostrar motions` off hides every motion.
- **Other types.** `Texto lateral` (`Frases (una por línea)`, up to 3), `Tarjeta` (`Texto` and `Elementos (uno por línea)`, up to 4, entering one by one: take screenshots 0.5 s apart) and `Dato` (`Cifra`, `Etiqueta`).
- **Edit.** Change `Texto` and leave the field: the preview shows it. Change `Inicio (s)` and `Final (s)`: it appears and disappears at those moments. Press a `Zona` button (`Arriba a la izquierda`, `Abajo`, ...): it moves. Press `Pequeño` or `Grande`. Change `Color de acento` (the colour input accepts `#12ab9f` through `browser_evaluate` with an `input` event): every motion takes it.
- **Limits.** `Texto` of a title holds up to 3 words and 40 characters: a fourth word is refused with an alert (`La petición no es válida.`) and the motion stays as it was.
- **Cuts.** Detect silences ([cortes](./cortes.md)), add a title at 9.0. Note what the clip says at that moment. Untick a silence cut before it: the title moves earlier with the audio and still shows over the same words. Tick it again: it returns to where it was. A title whose whole stretch is inside a cut is not shown, and shows again when that cut is restored.
- **Timeline.** Each motion is a block in the last row, named `Motion en 0:05.0: Título gigante`, dimmed when off. Choose it: the panel shows it selected and the preview jumps to it.
- **Undo and reload.** `Deshacer` reverts the last motion change. `location.reload()` keeps the motions, the colour and the switches.
- **Stored.** `edit.json` has `motions[]` (`type`, `start`, `end` in the original's clock, `layer`, `zone`, `size`, `fields`, `on`, `edited`, `source`, `reason`) and `motionStyle` (`accent`, `on`).

- **Subtitle band.** With subtitles on, a `Frente` motion stays clear of the subtitle lines that are drawn while it shows (a line whose words are all cut does not count): above them from a bottom zone, below them from a top zone, and the centre row shrinks around them. If both cannot hold, staying whole inside the frame wins; the motion moves to the other side of the line or shrinks (down to about a third) before it covers the subtitles. A `Pantalla completa` scene or image keeps the subtitles on top. The scene's background fades in in 0.3 s.
- **Long text.** A title of 3 words with a long word, three long phrases in `Texto lateral`, a card with four long items, a long `Etiqueta` and a scene with four steps are never cut off or broken by letter, in both formats. When the content is taller than its zone it is scaled down as a whole (smaller text, never clipped): a card with a 34-character title and four 39-character items at `Grande` in 16:9 shows its title and all four items in every zone, `Abajo` included.
- **Field limits.** Under each text field a note shows `n de 40 caracteres`; the list fields (`Frases`, `Elementos`, `Pasos`) say `Hasta N líneas de 40 caracteres; lo que pase se corta al guardar.` and turn red while you are over the limit (more lines than the type allows, or a line over 40).
- **Switches at once.** `Mostrar motions` and a motion's checkbox change as soon as you click them. Two quick clicks (the master switch and a motion's) are both saved; if saving fails, the box goes back.
- **Panel width.** At 1280x800 the five tabs wrap to a second row (`Exportar` is complete) and the Motions fields stay inside the column.

## Gotchas

- Text fields and the colour save a moment after typing or when the field loses focus; the number fields save with Enter or on leaving.
- The list of `Motions` and the checkboxes use the type name and the start time, so two motions with the same type and time have the same name.
- The preview rebuilds on every change. Wait about 2 seconds before a screenshot.
- A motion's times are the original's clock; the timeline's playhead and `Posición` are the final video's.
- Exports with motions take about as long as without (see [exportar](./exportar.md)).
