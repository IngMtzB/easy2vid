# transcripcion

A user turns the speech of an imported video into words with times, locally. The words are listed, a click moves the video to a word, and the project's glossary decides how names are spelled.

## Sub-features

- `transcripcion-palabras` lists the words of the video in the `Transcripción` tab.
- `transcripcion-saltar` moves the preview to a word when it is chosen.
- `transcripcion-glosario` spells a glossary term as the person wrote it.
- `transcripcion-error` shows why a transcription failed and leaves the edit as it was.

## How to get to it (user POV)

- In the left column open `Ajustes del proyecto`, write `Espinaverde` in `Glosario` (one term per line), choose `Guardar`.
- With a video selected, open the tab `Transcripción` in the right panel and choose `Transcribir`. `Crear primera edición` runs it first, then the cuts.

## Driving it with Playwright

Preconditions:

- A project with `fixtures/sintetico.mp4` imported, as in [importar](./importar.md). Language `Español`, so `Idioma del video` is `Español`.

- **Glossary.** Open `Ajustes del proyecto`, fill `Glosario` with `Espinaverde`, choose `Guardar`. `Guardado` appears.
- **Transcribe.** Choose `Transcribir`. A progress bar shows `Descargando whisper (solo la primera vez)` on a Windows machine that never ran it, then `Transcribiendo`. Wait with `time` and snapshot again until the button reads `Transcribir de nuevo`.
- **Words.** The text `105 palabras` appears (whisper `small` on the fixture). The words are buttons: `ya`, `está`, `grabando`, ... up to `próximo.`.
- **Glossary result.** The button `Espinaverde` is in the list. Without the glossary entry it reads `espinaverde`.
- **Jump.** Choose the word `cactus` of the second sentence. The time under the picture moves to about `0:08` and the clock digits in the screenshot read about `08.1` to `09.0`.
- **Stored.** `edit.json` has `words` with `id`, `text`, `start`, `end` in the original's clock, and `subtitles.groups`.

## Gotchas

- The model download of the first run happens inside whisper and shows no percentage; the job sits at `Transcribiendo` for a while.
- Whisper's word times drift on this clip (`Un` of the first take is at 8.09 s while the voice starts at 9.3 s). Silence cuts come from the audio, not from the word times; agent cuts use the words exactly as asked.
- To prove the error path stop the network before the very first transcription on a fresh data folder: an alert says `No se pudo preparar whisper para transcribir...` and the edit does not change.
