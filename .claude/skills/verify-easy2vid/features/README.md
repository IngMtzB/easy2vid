# easy2vid verification map

The maintained source for proving what a user can do. Read the skill's Launch and Drive sections first.

## Baseline

- A fresh instance from `verify.mjs start`: no projects, port 4820. The interface starts in the browser's language (English in a fresh browser): set `Language` in the header to `Español`.
- The main clip is `fixtures/sintetico.mp4`: 720x1280, 30 fps, 37.667 s, with audio and no person. `fixtures/persona.mp4` is 4 s of two people on a bridge (1280x720, _Tears of Steel_, CC BY 3.0), the only one that can prove motions behind the person; `fixtures/imagen.png` is a generated 480x270 image. `fixtures/sintetico.json` has its true segments and `fixtures/sintetico.transcript.json` what whisper `small` hears.
- Transcribing needs whisper (downloaded on first use on Windows x64, with its model, so it needs the network once). The agent cuts and motions need `claude` or `gemini` installed and signed in; `Ajustes del proyecto` chooses which.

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
- [motions](./motions.md): giant titles, side texts, cards, stats and full scenes, edited and following the cuts.
- [motions-imagen](./motions-imagen.md): project images as a card or full screen with the camera in a box.
- [motions-detras](./motions-detras.md): motions behind the person, with the local silhouette.
- [motions-agente](./motions-agente.md): motions proposed by Claude or Gemini from what is said.
- [exportar](./exportar.md): choose 9:16 or 16:9, export an MP4, follow its progress and download it.
