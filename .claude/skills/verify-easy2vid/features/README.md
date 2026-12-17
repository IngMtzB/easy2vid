# easy2vid verification map

The maintained source for proving what a user can do. Read the skill's Launch and Drive sections first.

## Baseline

- A fresh instance from `verify.mjs start`: no projects, port 4820, interface in `Español`.
- The clip is `fixtures/sintetico.mp4`: 720x1280, 30 fps, 37.667 s, with audio.

## Feature entry contract

Each file has an H1, one paragraph, and four H2 sections in this order: `Sub-features`, `How to get to it (user POV)`, `Driving it with Playwright`, `Gotchas`. Name only what a user sees or what ends up stored.

## Features

- [importar](./importar.md): create a project and import a video, with its errors.
- [vista-previa](./vista-previa.md): play, pause, seek and mute.
- [exportar](./exportar.md): export an MP4, follow its progress and download it.
