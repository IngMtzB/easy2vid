# vista-previa

A user watches the video as it will be exported, and moves to any moment.

## Sub-features

- `vista-previa-reproducir` plays and pauses with sound.
- `vista-previa-saltar` jumps to a moment.
- `vista-previa-silenciar` mutes and unmutes.

## How to get to it (user POV)

- Open a project with a video. The most recent one is selected.
- Choose another video under `Videos`.

## Driving it with Playwright

Preconditions:

- A project with `fixtures/sintetico.mp4` imported, as in [importar](./importar.md).

- **Ready.** The region `Vista previa` shows the clip, and `Reproducir` is enabled. The time reads `0:00 / 0:37`.
- **Jump.** Set the slider `Posición` to `20`. The time reads `0:20 / 0:37` and the digits in the picture read `20.0`.
- **Play.** Choose `Reproducir`. The button becomes `Pausar`, and the time advances between two snapshots.
- **Pause.** Choose `Pausar`. The time stays the same between two snapshots.
- **Mute.** Choose `Silenciar`. The button becomes `Activar sonido`.

## Gotchas

- The picture is in an iframe, so the snapshot does not include the clip's digits. Read them from the screenshot.
- The arrow keys on the slider move one frame each.
