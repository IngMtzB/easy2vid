import { useMemo, useRef, useState } from "react";
import type { Health, Project, Video } from "../../shared/api.ts";
import { editKept, finalToSource } from "../../shared/timeline.ts";
import { CutsPanel } from "./CutsPanel.tsx";
import { ErrorNote } from "./ErrorNote.tsx";
import { ExportPanel } from "./ExportPanel.tsx";
import { useT } from "./i18n.ts";
import { JobNote } from "./JobNote.tsx";
import { Preview, type PreviewHandle } from "./Preview.tsx";
import { Transcript } from "./Transcript.tsx";
import { isActive, useVideo } from "./useVideo.ts";

type Tab = "transcript" | "cuts" | "export";

/** Lo que se ve de un video: la barra de acciones, la vista previa y el panel de lo seleccionado. */
export function VideoEditor({ video, project, health }: { video: Video; project: Project; health: Health | null }) {
  const t = useT();
  const state = useVideo(video);
  const preview = useRef<PreviewHandle>(null);
  const [tab, setTab] = useState<Tab>("transcript");
  const [finalTime, setFinalTime] = useState(0);
  const kept = useMemo(() => editKept(state.edit), [state.edit]);
  const busy = Object.values(state.jobs).some(isActive);
  const tabs: { id: Tab; label: string }[] = [
    { id: "transcript", label: t.tabTranscript },
    { id: "cuts", label: t.tabCuts },
    { id: "export", label: t.tabExport },
  ];

  return (
    <>
      <div className="center">
        <div className="toolbar">
          <button type="button" className="primary" disabled={busy} onClick={() => state.firstEdit()}>
            {t.firstEdit}
          </button>
          <button type="button" disabled={!state.undoDepth} onClick={() => state.undo()}>
            {t.undo}
          </button>
          {state.error && <ErrorNote code={state.error} />}
        </div>
        <Preview videoId={video.id} edit={state.edit} onTime={setFinalTime} handle={preview} />
        {Object.values(state.jobs).map((job) => job.type !== "export" && <JobNote key={job.id} job={job} />)}
      </div>
      <aside className="panel">
        <div role="tablist" aria-label={t.tabs} className="tabs">
          {tabs.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`tab-${id}`}
              aria-selected={tab === id}
              aria-controls="tab-body"
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <div id="tab-body" role="tabpanel" aria-labelledby={`tab-${tab}`}>
          {tab === "transcript" && (
            <Transcript
              state={state}
              kept={kept}
              sourceTime={finalToSource(kept, finalTime)}
              onSeek={(to) => preview.current?.seek(to)}
            />
          )}
          {tab === "cuts" && (
            <CutsPanel
              state={state}
              kept={kept}
              project={project}
              health={health}
              onSeek={(to) => preview.current?.seek(to)}
            />
          )}
          {tab === "export" && <ExportPanel videoId={video.id} state={state} />}
        </div>
      </aside>
    </>
  );
}
