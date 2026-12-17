import { mkdir, readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import type { Edit } from "../shared/api.ts";
import { AppError } from "./errors.ts";
import { readEdit, writeJson } from "./store.ts";

export const HISTORY_MAX = 50;
const pad = (revision: number) => String(revision).padStart(8, "0");

/**
 * Único camino para escribir edit.json: una cola por video, revisión que sube con cada cambio
 * y una copia de la versión anterior en history/, acotada, que es lo que deshace.
 */
export class Edits {
  readonly #queues = new Map<string, Promise<unknown>>();

  #locked<T>(dir: string, work: () => Promise<T>): Promise<T> {
    const run = (this.#queues.get(dir) ?? Promise.resolve()).then(work, work);
    this.#queues.set(
      dir,
      run.catch(() => {}),
    );
    return run;
  }

  /** `expected` es la revisión que la persona leyó; un trabajo que termina solo pasa `null` y se aplica sobre lo vigente. */
  update(dir: string, expected: number | null, change: (current: Edit) => Edit): Promise<Edit> {
    return this.#locked(dir, async () => {
      const current = await readEdit(dir);
      if (expected !== null && expected !== current.revision)
        throw new AppError("revision_conflict", `The edit changed (revision ${current.revision}); read it again`);
      const next = { ...change(current), revision: current.revision + 1 };
      const history = join(dir, "history");
      await mkdir(history, { recursive: true });
      await writeJson(join(history, `${pad(current.revision)}.json`), current);
      for (const old of (await readdir(history)).sort().slice(0, -HISTORY_MAX))
        await rm(join(history, old), { force: true });
      await writeJson(join(dir, "edit.json"), next);
      return next;
    });
  }

  undo(dir: string): Promise<Edit> {
    return this.#locked(dir, async () => {
      const history = join(dir, "history");
      const last = (await readdir(history).catch(() => [])).sort().at(-1);
      if (!last) throw new AppError("nothing_to_undo", "There is nothing to undo");
      const current = await readEdit(dir);
      const previous: Edit = JSON.parse(await readFile(join(history, last), "utf8"));
      const next = { ...previous, revision: current.revision + 1 };
      await writeJson(join(dir, "edit.json"), next);
      await rm(join(history, last), { force: true });
      return next;
    });
  }

  /** Cuántos pasos se pueden deshacer. */
  async depth(dir: string): Promise<number> {
    return (await readdir(join(dir, "history")).catch(() => [])).length;
  }
}
