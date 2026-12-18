---

name: verify-easy2vid
description: Launch easy2vid with disposable data, drive it in a real browser and prove a feature works. Use before claiming that a change to importing, previewing, editing or exporting works.
---

# Verify easy2vid

easy2vid is a local web app. One Node process serves the UI and the API, and it runs the programs the person already has: FFmpeg, whisper through HyperFrames and, for the agent cuts, `claude` or `gemini`. It has no accounts, so the account of every claim is `local`. Run every command from the root of the checkout you are proving.

## Launch

```bash
npm ci
node .claude/skills/verify-easy2vid/verify.mjs start
```

It builds the UI, starts the server on port 4820 with an empty data folder under the system temp folder, waits until it is usable and runs the doctor. Ready is a line with `"ready":true`. The server log is `server.log` in the folder above the `home` that line prints. `VERIFY_PORT=<port>` before the command runs a second copy side by side: use it in every later command too.

## Doctor

```bash
node .claude/skills/verify-easy2vid/verify.mjs doctor
```

It fails with a `PROBLEM` line when the process is gone, when it belongs to another checkout, or when FFmpeg or HyperFrames is missing. Run it first whenever something looks off. Never drive an instance this skill did not start, such as the one a person has on port 4810.

## Drive

- Open `http://localhost:4820` with the Playwright MCP tools, at 1280x800.
- A fresh browser starts in **English** (the browser's own language decides, and it is then remembered). The language select is in the header, labelled `Language` (`Idioma` once Spanish): set it to `Español` first. The feature map uses the Spanish labels.
- Changing the language replaces the snapshot references. Take a new snapshot after it.
- `browser_wait_for` with a text gives up after 5 seconds. For an export, wait with `time` (up to 30) and take a new snapshot until the state changes.
- Two console warnings about the preview iframe sandbox are expected. A refused import (`package.json`, a text file) also leaves one expected `400` in the console: it is the API refusing the file, not a bug.
- To reload the page, run `location.reload()` through `browser_evaluate`. Navigating to the same hash URL (`#/projects/<id>`) does not reload anything.
- A heavy job (a silhouette, an export) can take minutes: poll `browser_snapshot` with `browser_wait_for` `time` of 30 instead of waiting for a text. An export with motions takes about as long as one without (about 74 s for the 38 s synthetic clip).
- Use accessible names from the snapshot. The preview is an iframe inside `hyperframes-player`, so read its picture from a screenshot.
- To import, choose `Importar video` and answer the file dialog with `browser_file_upload` and the absolute path of `fixtures/sintetico.mp4` in this checkout. `fixtures/persona.mp4` (two people, for motions behind the person) and `fixtures/imagen.png` (for images) are imported and uploaded the same way.
- To put the preview at an exact time, set the slider `Posición` (it counts the final video's seconds) through `browser_evaluate`; a plain drag is not precise:

  ```js
  () => { const el = document.querySelector('input[aria-label="Posición"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, "5");
    el.dispatchEvent(new Event("input", { bubbles: true })); }
  ```

  Wait about 2 seconds before a screenshot.
- The control that turns one cut on or off is the checkbox in the tab `Cortes` named like `Cortar Silencios de 0:08.0 a 0:09.2` (the checkboxes `Silencios (5)` and the like turn a whole type). The block in the timeline only selects the cut.
- The clip shows its own time in large digits. `fixtures/sintetico.json` lists what is said and when. Compare with it.

## Evidence

- Capture the action and the state it leaves: a snapshot and a screenshot right after it, console errors and failed requests. Give `browser_take_screenshot` an absolute `filename` path: a relative one is resolved against the browser's own folder, not the checkout.
- Confirm on disk too. `<home>/projects/<project>/videos/<video>/edit.json` is the stored edit, next to `original.*` and `export.mp4`.
- Measure an exported file with `node .claude/skills/verify-easy2vid/verify.mjs probe <file>`. A finished progress bar is not proof.
- Save evidence outside the data folder: the folder the caller names, or `.claude/minions/verify/`, which Git ignores.
- **This repository is public.** Use only the clips in `fixtures/`. Never import, capture or name a personal recording.

## Cleanup

```bash
node .claude/skills/verify-easy2vid/verify.mjs stop
```

It stops only the process it started, with its children, and deletes the disposable data folder. Evidence stays. Run it after a failed attempt too, and then check that the evidence files still exist.

## Features

Read [the feature map](./features/README.md), then the file of the feature you are proving.
