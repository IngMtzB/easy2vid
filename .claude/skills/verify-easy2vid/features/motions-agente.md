# motions-agente

A user asks Claude Code or Gemini CLI for motions taken from what is said. `Crear primera edición` now transcribes, cuts and proposes motions. Repeating the step replaces the agent's motions the person did not touch.

## Sub-features

- `motions-agente-primera` proposes motions inside what is kept, each with type, text from the speech and a reason.
- `motions-agente-repetir` keeps edited and manual motions when the step is repeated.
- `motions-agente-error` shows the error and leaves the edit unchanged when the program is missing or answers badly.

## How to get to it (user POV)

- `Crear primera edición` above the preview, or `Proponer motions con el agente` in the tab `Motions` (needs a transcript). `Ajustes del proyecto` chooses `Programa del agente`.

## Driving it with Playwright

Preconditions:

- A project with `fixtures/sintetico.mp4` imported, `Idioma` set to `Español`, and `claude` or `gemini` installed and signed in (the header does not say it; `Ajustes del proyecto` warns when the program is missing). This uses the person's real subscription: run it once per provider.

- **Provider.** Open `Ajustes del proyecto`, choose `Claude` or `Gemini` in `Programa del agente`, press `Guardar` (`Guardado`).
- **First edit.** Press `Crear primera edición`. Progress goes `Transcribiendo`, `Pidiéndole al agente las partes a cortar`, then `Pidiéndole al agente los motions`; it ends in under a minute (Claude about 20 s, Gemini up to a minute). Open `Motions`: about five motions for the 37 s clip, each `Título gigante`, `Dato`, `Texto lateral`..., with text from what is said (`Flores de noche`, `Compártelo`) and a reason line (`Resalta el dato curioso...`).
- **Rules.** Read `edit.json`: every motion has `source: "agent"`, `edited: false`, `start`/`end` inside a part that is kept (compare with the active `cuts`), and none overlaps another. Each type has its fields within the limits (a title up to 3 words).
- **Repeat.** Edit the text of one agent motion, turn another one off, add a manual one. Press `Proponer motions con el agente`: the edited, the turned-off and the manual ones are still there with their changes; the others were replaced and no new one overlaps a kept one.
- **Missing or bad.** To see the error, choose in `Ajustes del proyecto` the provider that is not installed (or start the server with a `PATH` that lacks it): `Proponer motions con el agente` shows `No se encontró el programa del agente. Instálalo, inicia sesión y vuelve a intentarlo.` and `Motions` and `edit.json` stay as they were (same `revision`). A bad answer (not valid JSON, an id that does not exist, a text over its limit) shows `El agente no respondió bien. La edición no cambió.` after one retry; this one is covered by `npm test` with fixed answers.
- **Privacy.** The hint under the button says only the transcript text goes to the program, not the video or the images.

## Gotchas

- `Crear primera edición` needs the agent to answer twice (cuts and motions): if the first fails, the next steps do not run.
- The agent never proposes images, and `Detrás de la persona` is rare (a motion behind the person on the synthetic clip finds nobody: it computes an empty silhouette).
- A motion proposed `Detrás` starts a silhouette in the background after the page loads.
