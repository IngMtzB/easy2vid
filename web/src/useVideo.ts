import { useCallback, useEffect, useRef, useState } from "react";
import type { CutMethod, Edit, EditPatch, Job, JobType, Matte, Video } from "../../shared/api.ts";
import { missingStretches, neededStretches } from "../../shared/motions.ts";
import { api, errorCode } from "./api.ts";
import type { ErrorKey } from "./i18n.ts";

const active = (job?: Job) => job?.status === "queued" || job?.status === "running";

/** El estado vivo de un video: su edit.json con la revisión que se leyó, y sus trabajos. */
export function useVideo(video: Video) {
  const [edit, setEdit] = useState(video.edit);
  const [undoDepth, setUndoDepth] = useState<number | null>(null);
  const [error, setError] = useState<ErrorKey | null>(null);
  const [exportedRevision, setExportedRevision] = useState(video.exportedRevision);
  const [jobs, setJobs] = useState<Partial<Record<JobType, Job>>>(() =>
    Object.fromEntries(video.jobs.map((j) => [j.type, j])),
  );
  // Las siluetas listas: sin ellas, un motion «detrás» se ve al frente.
  const [mattes, setMattes] = useState<Matte[]>([]);
  const current = useRef(edit);
  current.current = edit;
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const adopt = useCallback((state: { edit: Edit; undoDepth: number }) => {
    current.current = state.edit;
    setEdit(state.edit);
    setUndoDepth(state.undoDepth);
  }, []);

  const reloadMattes = useCallback(() => api.mattes(video.id).then(setMattes, () => {}), [video.id]);
  useEffect(() => void reloadMattes(), [reloadMattes]);

  const reload = useCallback(() => api.edit(video.id).then(adopt, (e) => setError(errorCode(e))), [video.id, adopt]);
  useEffect(() => void reload(), [reload]);

  /** Los cambios salen de uno en uno, cada uno con la revisión que dejó el anterior. */
  const change = useCallback(
    (run: () => Promise<{ edit: Edit; undoDepth: number }>) => {
      const next = queue.current.then(async () => {
        setError(null);
        try {
          adopt(await run());
          return true;
        } catch (e) {
          setError(errorCode(e));
          if (errorCode(e) === "revision_conflict") await reload();
          return false; // quien llama puede deshacer lo que mostró de antemano
        }
      });
      queue.current = next;
      return next;
    },
    [adopt, reload],
  );
  const patch = useCallback(
    /** Una función recibe la edición vigente cuando le toca salir, no la de cuando se pidió: dos cambios seguidos no se pisan. */
    (changes: Omit<EditPatch, "revision"> | ((latest: Edit) => Omit<EditPatch, "revision">)) =>
      change(() =>
        api.patchEdit(video.id, {
          ...(typeof changes === "function" ? changes(current.current) : changes),
          revision: current.current.revision,
        }),
      ),
    [change, video.id],
  );
  const undo = useCallback(() => change(() => api.undo(video.id)), [change, video.id]);

  /** Sigue un trabajo hasta que termina. Al acabar uno que cambia la edición, la vuelve a leer. */
  const track = useCallback(
    async (first: Job): Promise<Job> => {
      let job = first;
      setJobs((all) => ({ ...all, [job.type]: job }));
      while (active(job) && alive.current) {
        await new Promise((r) => setTimeout(r, 700));
        try {
          job = await api.job(job.id);
        } catch (e) {
          setError(errorCode(e));
          break;
        }
        setJobs((all) => ({ ...all, [job.type]: job }));
      }
      if (job.status === "done" && job.type !== "export" && alive.current) await reload();
      if (job.status === "done" && (job.type === "matte" || job.type === "export") && alive.current)
        await reloadMattes();
      return job;
    },
    [reload, reloadMattes],
  );
  const start = useCallback(
    async (type: JobType, methods?: CutMethod[]): Promise<Job | null> => {
      setError(null);
      const revision = current.current.revision;
      try {
        const job = await track(await api.startJob(video.id, type, methods));
        if (type === "export" && job.status === "done") setExportedRevision(revision);
        return job;
      } catch (e) {
        setError(errorCode(e));
        return null;
      }
    },
    [track, video.id],
  );
  // Trabajos que seguían en marcha al abrir la página.
  useEffect(() => {
    for (const job of video.jobs) if (active(job)) void track(job);
  }, [video.jobs, track]);

  /** Todo en un clic: transcribe, corta y propone motions. Si un paso falla, los siguientes no corren. */
  const firstEdit = useCallback(async () => {
    if ((await start("transcribe"))?.status !== "done") return;
    if ((await start("cuts", ["silence", "agent"]))?.status === "done") await start("motions");
  }, [start]);

  // Los motions «detrás» necesitan la silueta de la persona: se pide sola, un momento después del último cambio.
  const missing = missingStretches(neededStretches(edit), mattes, edit.source.duration);
  const wanted = JSON.stringify(missing);
  const asked = useRef("");
  const matteBusy = active(jobs.matte);
  useEffect(() => {
    if (missing.length === 0 || matteBusy || asked.current === wanted) return;
    const timer = setTimeout(() => {
      asked.current = wanted; // si falla, no se insiste con lo mismo
      void start("matte");
    }, 1200);
    return () => clearTimeout(timer);
  }, [wanted, matteBusy, missing.length, start]);

  return {
    edit,
    undoDepth,
    error,
    jobs,
    patch,
    undo,
    start,
    firstEdit,
    mattes,
    missing,
    latest: () => current.current,
    exported: video.exported || jobs.export?.status === "done",
    exportedRevision,
  };
}
export type VideoState = ReturnType<typeof useVideo>;
export const isActive = active;
