import { type FormEvent, useCallback, useContext, useEffect, useState } from "react";
import type { ProjectSummary } from "../../shared/api.ts";
import { api, errorCode } from "./api.ts";
import { ErrorNote } from "./ErrorNote.tsx";
import { type ErrorKey, LangContext, useT } from "./i18n.ts";

export function ProjectList() {
  const t = useT();
  const lang = useContext(LangContext);
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [loadError, setLoadError] = useState<ErrorKey | null>(null);
  const [createError, setCreateError] = useState<ErrorKey | null>(null);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);

  const load = useCallback(() => {
    setLoadError(null);
    api.projects().then(setProjects, (error) => setLoadError(errorCode(error)));
  }, []);
  useEffect(load, [load]);
  useEffect(() => {
    document.title = `${t.projects} · easy2vid`;
  }, [t]);

  const create = async (event: FormEvent) => {
    event.preventDefault();
    setCreating(true);
    setCreateError(null);
    try {
      location.hash = `#/projects/${(await api.createProject(name, { language: lang })).id}`;
    } catch (error) {
      setCreateError(errorCode(error));
      setCreating(false);
    }
  };

  return (
    <main className="page">
      <h1>{t.projects}</h1>
      <form className="create" onSubmit={create}>
        <label htmlFor="project-name">{t.projectName}</label>
        <div className="row">
          <input
            id="project-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
            autoComplete="off"
            required
          />
          <button type="submit" className="primary" disabled={creating || !name.trim()}>
            {t.createProject}
          </button>
        </div>
        {createError && <ErrorNote code={createError} />}
      </form>

      {loadError ? (
        <ErrorNote code={loadError} onRetry={load} />
      ) : !projects ? (
        <p className="muted" role="status">
          {t.loading}
        </p>
      ) : projects.length === 0 ? (
        <div className="empty">
          <p>{t.noProjects}</p>
          <p className="muted">{t.noProjectsHint}</p>
        </div>
      ) : (
        <ul className="projects">
          {projects.map((project) => (
            <li key={project.id}>
              <a href={`#/projects/${project.id}`}>
                <span className="name">{project.name}</span>
                <span className="muted">{t.videoCount(project.videoCount)}</span>
                <time className="muted" dateTime={project.createdAt}>
                  {new Date(project.createdAt).toLocaleDateString(lang, { dateStyle: "medium" })}
                </time>
              </a>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
