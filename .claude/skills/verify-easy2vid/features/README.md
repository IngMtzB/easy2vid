# easy2vid verification map

The maintained source for proving what a user can do. Read the skill's Launch and Drive sections first.

## Baseline

- A fresh instance from `verify.mjs start`: no projects, port 4820, interface in `Español`.
- The clip is `fixtures/sintetico.mp4`: 720x1280, 30 fps, 37.667 s, with audio. `fixtures/sintetico.json` has its true segments and `fixtures/sintetico.transcript.json` what whisper `small` hears.
- Transcribing needs whisper (downloaded on first use on Windows x64, with its model, so it needs the network once). The agent cuts need `claude` or `gemini` installed and signed in; `Ajustes del proyecto` chooses which.

## Feature entry contract

Each file has an H1, one paragraph, and four H2 sections in this order: `Sub-features`, `How to get to it (user POV)`, `Driving it with Playwright`, `Gotchas`. Name only what a user sees or what ends up stored.

## Features

- [importar](./importar.md): create a project and import a video, with its errors.
- [vista-previa](./vista-previa.md): play, pause, seek and mute.
- [transcripcion](./transcripcion.md): transcribe locally, jump to a word, glossary.
- [cortes](./cortes.md): cut silences from the audio with an adjustable margin and switches.
- [cortes-agente](./cortes-agente.md): repeated takes, fillers and weak parts with Claude or Gemini.
- [linea-de-tiempo](./linea-de-tiempo.md): kept and cut ranges, edge dragging, undo, reload.
- [subtitulos](./subtitulos.md): editable subtitles with the active word, position and three looks.
- [exportar](./exportar.md): choose 9:16 or 16:9, export an MP4, follow its progress and download it.
