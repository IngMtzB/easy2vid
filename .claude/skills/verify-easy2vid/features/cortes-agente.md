# cortes-agente

A user asks Claude or Gemini, already installed and signed in on the machine, to mark repeated takes, fillers and weak parts. The agent only proposes cuts: each one shows its type and reason, and every type has a switch.

## Sub-features

- `cortes-agente-proponer` marks the first repeated take and keeps the last.
- `cortes-agente-tipos` shows a type and a reason on every cut and a switch for each type.
- `cortes-agente-programa` follows the project's `Programa del agente`.
- `cortes-agente-error` shows a missing program or a bad answer and leaves the edit untouched.

## How to get to it (user POV)

- Choose `Claude` or `Gemini` in `Programa del agente` under `Ajustes del proyecto`, and `Guardar`.
- In the tab `Cortes`, choose `Buscar con el agente` (it needs a transcript).

## Driving it with Playwright

Preconditions:

- The clip imported and transcribed, as in [transcripcion](./transcripcion.md). `claude` or `gemini` installed and signed in; both are on the machine the skill was written on.

- **Ask.** Choose `Buscar con el agente`. The bar says `Pidiéndole al agente las partes a cortar` and ends in a few seconds with Claude, about 15 s with Gemini.
- **First take.** The list has a cut of type `Tomas repetidas` from the first word of the first take (whisper places it a bit early, over the pause before it, `0:08` to `0:09.3`) to about `0:11.7` and a reason in Spanish. The second take (12.3 to 16.2 s) is not cut. A `Partes flojas` cut covers `0:00.0` to about `0:02.8`: the whole question about recording, including the last `sí.` (the cut is exactly the words the agent named, never moved to a nearby pause).
- **Switches.** `Tomas repetidas (1)` and `Partes flojas (1)` are checkboxes. Untick one and its cuts stop applying: the final duration grows by their length.
- **Provider.** Change `Programa del agente` to the other one and ask again: the same retake appears.
- **Missing program.** Make the program unavailable (start the instance with a `PATH` without it) and ask: an alert says `No se encontró el programa del agente. Instálalo, inicia sesión y vuelve a intentarlo.`, the cut list is the same as before, and `Deshacer` is not enabled by this attempt.
- **Hint.** Under the buttons the text says that only the transcript text leaves the computer.

## Gotchas

- The agent may also mark a filler or a weak part you did not expect; compare with the `filler` and `loose` segments of `fixtures/sintetico.json`. Whisper hears the fillers (`este... eh...`) as words like `ésta en led`.
- It makes real calls to a provider: a few are fine, do not loop.
- A bad answer is retried once with the error; the second failure shows `El agente no respondió bien. La edición no cambió.`
