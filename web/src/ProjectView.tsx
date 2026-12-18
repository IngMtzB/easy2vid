import { useCallback, useEffect, useRef, useState } from "react";
import type { Health, Project, Video } from "../../shared/api.ts";
import { api, errorCode, uploadVideo } from "./api.ts";
import { ErrorNote } from "./ErrorNote.tsx";
import { clock, type ErrorKey, useT } from "./i18n.ts";
import { ProjectSettings } from "./ProjectSettings.tsx";
import { VideoEditor } from "./VideoEditor.tsx";

interface Upload {
  name: string;
  sent: number;
  abort: AbortController;
}

export function ProjectView({
  projectId,
  firstVideo,
  health,
}: {
  projectId: string;
  /** Video que dejaba el enlace al recargar; si ya no existe se abre el primero. */
  firstVideo: string | null;
  health: Health | null;
}) {
  const t = useT();
  const [project, setProject] = useState<Project | null>(null);
  const [videos, setVideos] = useState<Video[] | null>(null);
  const [selected, setSelected] = useState<string | null>(firstVideo);
  const [loadError, setLoadError] = useState<ErrorKey | null>(null);
  const [upload, setUpload] = useState<Upload | null>(null);
  const [importError, setImportError] = useState<ErrorKey | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const uploading = useRef<AbortController>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const [projects, list] = await Promise.all([api.projects(), api.videos(projectId)]);
      setProject(projects.find((p) => p.id === projectId) ?? null);
      setVideos(list);
    } catch (error) {
      setLoadError(errorCode(error));
    }
  }, [projectId]);

  useEffect(() => {
    load();
    return () => uploading.current?.abort();
  }, [load]);
  useEffect(() => {
    if (project) document.title = `${project.name} · easy2vid`;
  }, [project]);

  const importFile = async (file: File) => {
    const abort = new AbortController();
    uploading.current = abort;
    const onProgress = (sent: number) => setUpload({ name: file.name, sent, abort });
    setImportError(null);
    onProgress(0);
    try {
      const video = await uploadVideo(projectId, file, onProgress, abort.signal);
      setVideos((list) => [video, ...(list ?? [])]);
      setSelected(video.id);
    } catch (error) {
      if (!abort.signal.aborted) setImportError(errorCode(error));
    } finally {
      setUpload(null);
    }
  };

  const shownId = (videos?.find((v) => v.id === selected) ?? videos?.[0])?.id;
  useEffect(() => {
    // replaceState: guarda el video en el enlace sin llenar el historial ni volver a pintar la ruta
    const hash = `#/projects/${projectId}/videos/${shownId}`;
    if (shownId && location.hash !== hash) history.replaceState(null, "", hash);
  }, [projectId, shownId]);

  if (loadError)
    return (
      <main className="page">
        <ErrorNote code={loadError} onRetry={load} />
      </main>
    );
  if (!videos || !project)
    return (
      <main className="page">
        <p className="muted" role="status">
          {t.loading}
        </p>
      </main>
    );

  const video = videos.find((v) => v.id === selected) ?? videos[0];
  const importButton = (
    <button
      type="button"
      className={video ? "" : "primary"}
      disabled={upload !== null}
      onClick={() => picker.current?.click()}
    >
      {t.importVideo}
    </button>
  );

  return (
    <main className="studio">
      <input
        ref={picker}
        type="file"
        accept="video/*,.mkv,.mov"
        aria-label={t.importVideo}
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) importFile(file);
          e.target.value = ""; // permite volver a elegir el mismo archivo
        }}
      />
      <aside className="sidebar">
        <a className="back" href="#/">
          {t.projects}
        </a>
        <h1>{project.name}</h1>
        <ProjectSettings project={project} health={health} onChange={setProject} />
        {video && importButton}
        {upload && (
          <div className="upload">
            <label htmlFor="upload-progress">
              {upload.sent < 1 ? t.uploading(upload.name) : t.analyzing(upload.name)}
            </label>
            <progress id="upload-progress" value={upload.sent < 1 ? upload.sent : undefined} />
            <button type="button" onClick={() => upload.abort.abort()}>
              {t.cancel}
            </button>
          </div>
        )}
        {importError && <ErrorNote code={importError} />}
        {video && (
          <>
            <h2>{t.videos}</h2>
            <ul className="videos">
              {videos.map((v) => (
                <li key={v.id}>
                  <button type="button" aria-current={v.id === video.id} onClick={() => setSelected(v.id)}>
                    <span className="name" title={v.edit.source.name}>
                      {v.edit.source.name}
                    </span>
                    <span className="muted">
                      {clock(v.edit.source.duration)} · {v.edit.format}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </aside>
      {video ? (
        <VideoEditor key={video.id} video={video} project={project} health={health} />
      ) : (
        <section className="stage stage-empty">
          <h2>{t.noVideos}</h2>
          {importButton}
          <p className="muted">{t.importHint}</p>
        </section>
      )}
    </main>
  );
}
