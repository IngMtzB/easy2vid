import { useMemo, useRef, useState } from "react";
import type { Health, Project, Video } from "../../shared/api.ts";
import { groupMoment } from "../../shared/subtitles.ts";
import { editKept, finalToSource, sourceToFinal } from "../../shared/timeline.ts";
import { CutsPanel } from "./CutsPanel.tsx";
import { ErrorNote } from "./ErrorNote.tsx";
import { ExportPanel } from "./ExportPanel.tsx";
import { useT } from "./i18n.ts";
import { JobNote } from "./JobNote.tsx";
import { MotionsPanel } from "./MotionsPanel.tsx";
import { Preview, type PreviewHandle } from "./Preview.tsx";
import { SubtitlesPanel } from "./SubtitlesPanel.tsx";
import { Timeline } from "./Timeline.tsx";
import { Transcript } from "./Transcript.tsx";
import { isActive, useVideo } from "./useVideo.ts";

type Tab = "transcript" | "cuts" | "subtitles" | "motions" | "export";

/** Lo que se ve de un video: la barra de acciones, la vista previa y el panel de lo seleccionado. */
export function VideoEditor({ video, project, health }: { video: Video; project: Project; health: Health | null }) {
  const t = useT();
  const state = useVideo(video);
  const preview = useRef<PreviewHandle>(null);
  const [tab, setTab] = useState<Tab>("transcript");
  const [finalTime, setFinalTime] = useState(0);
  // Las imágenes del proyecto cambian la composición (una borrada deja de dibujarse) sin cambiar la edición.
  const [imagesRev, setImagesRev] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [selectedGroup, setSelectedGroup] = useState<string | null>(null);
  const [selectedMotion, setSelectedMotion] = useState<string | null>(null);
  const kept = useMemo(() => editKept(state.edit), [state.edit]);
  const { duration } = state.edit.source;
  const sourceTime = finalToSource(kept, finalTime);
  const seekSource = (to: number) => preview.current?.seek(sourceToFinal(kept, to));
  // Elegir una línea, en la lista o en la línea de tiempo, lleva la vista previa a un momento en que se ve.
  const showGroup = (id: string | null) => {
    setSelectedGroup(id);
    if (id === null) return;
    setTab("subtitles");
    const group = state.edit.subtitles.groups.find((g) => g.id === id);
    if (group) preview.current?.seek(groupMoment(group, kept));
  };
  // Igual con un motion: la vista previa va a un momento en que se ve, ya con su entrada hecha.
  const showMotion = (id: string | null) => {
    setSelectedMotion(id);
    if (id === null) return;
    setTab("motions");
    const motion = state.edit.motions.find((m) => m.id === id);
    if (!motion) return;
    const [at, to] = [sourceToFinal(kept, motion.start), sourceToFinal(kept, motion.end)];
    preview.current?.seek(at + Math.min(0.8, Math.max(0, (to - at) / 2)));
  };
  const busy = Object.values(state.jobs).some(isActive);
  const tabs: { id: Tab; label: string }[] = [
    { id: "transcript", label: t.tabTranscript },
    { id: "cuts", label: t.tabCuts },
    { id: "subtitles", label: t.tabSubtitles },
    { id: "motions", label: t.tabMotions },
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
        <Preview
          videoId={video.id}
          edit={state.edit}
          version={state.edit.revision * 1_000_000 + imagesRev * 1000 + state.mattes.length}
          onTime={setFinalTime}
          handle={preview}
        />
        <Timeline
          edit={state.edit}
          kept={kept}
          sourceTime={sourceTime}
          selected={selected}
          onSelect={setSelected}
          selectedGroup={selectedGroup}
          onSelectGroup={showGroup}
          selectedMotion={selectedMotion}
          onSelectMotion={showMotion}
          onSeek={seekSource}
          onMove={(id, range) =>
            state.patch({ cuts: state.edit.cuts.map((c) => (c.id === id ? { ...c, ...range } : c)) })
          }
          onAdd={() => {
            const start = Math.min(sourceTime, Math.max(0, duration - 1));
            state.patch({
              cuts: [
                ...state.edit.cuts,
                { type: "manual", start, end: Math.min(duration, start + 1), on: true, reason: t.manualReason },
              ],
            });
          }}
          onRemove={
            state.edit.cuts.find((c) => c.id === selected)?.type === "manual"
              ? () => {
                  state.patch({ cuts: state.edit.cuts.filter((c) => c.id !== selected) });
                  setSelected(null);
                }
              : null
          }
        />
        {/* El avance y el error de un trabajo salen una sola vez: en su pestaña si está abierta, y si no, aquí. */}
        {Object.values(state.jobs).map(
          (job) =>
            job.type !== "export" &&
            !(job.type === "transcribe" && tab === "transcript") &&
            !(job.type === "cuts" && tab === "cuts") &&
            !((job.type === "motions" || job.type === "matte") && tab === "motions") && (
              <JobNote key={job.id} job={job} />
            ),
        )}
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
            <Transcript state={state} kept={kept} sourceTime={sourceTime} onSeek={(to) => preview.current?.seek(to)} />
          )}
          {tab === "cuts" && (
            <CutsPanel
              state={state}
              kept={kept}
              project={project}
              health={health}
              selected={selected}
              onSelect={setSelected}
              onSeek={(to) => preview.current?.seek(to)}
            />
          )}
          {tab === "subtitles" && <SubtitlesPanel state={state} selected={selectedGroup} onSelect={showGroup} />}
          {tab === "motions" && (
            <MotionsPanel
              state={state}
              project={project}
              selected={selectedMotion}
              onSelect={showMotion}
              sourceTime={sourceTime}
              onImagesChange={() => setImagesRev((n) => n + 1)}
            />
          )}
          {tab === "export" && <ExportPanel videoId={video.id} state={state} />}
        </div>
      </aside>
    </>
  );
}
