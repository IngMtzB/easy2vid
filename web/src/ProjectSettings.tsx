import { type FormEvent, useState } from "react";
import type { Health, Language, Project, ProviderId } from "../../shared/api.ts";
import { api, errorCode } from "./api.ts";
import { ErrorNote } from "./ErrorNote.tsx";
import { type ErrorKey, useT } from "./i18n.ts";

const PROVIDERS: ProviderId[] = ["claude", "gemini"];
export const PROVIDER_NAMES: Record<ProviderId, string> = { claude: "Claude", gemini: "Gemini" };

export function ProjectSettings({
  project,
  health,
  onChange,
}: {
  project: Project;
  health: Health | null;
  onChange: (project: Project) => void;
}) {
  const t = useT();
  const [language, setLanguage] = useState<Language>(project.language);
  const [provider, setProvider] = useState<ProviderId>(project.provider);
  const [glossary, setGlossary] = useState(project.glossary.join("\n"));
  const [error, setError] = useState<ErrorKey | null>(null);
  const [saved, setSaved] = useState(false);
  const missing = health && !health.tools[provider].available;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    try {
      const next = await api.updateProject(project.id, { language, provider, glossary: glossary.split("\n") });
      setGlossary(next.glossary.join("\n"));
      onChange(next);
      setSaved(true);
    } catch (e) {
      setError(errorCode(e));
    }
  };
  const edit =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setSaved(false);
    };

  return (
    <details className="settings">
      <summary>{t.projectSettings}</summary>
      <form onSubmit={save}>
        <label>
          {t.videoLanguage}
          <select value={language} onChange={(e) => edit(setLanguage)(e.target.value as Language)}>
            <option value="es">Español</option>
            <option value="en">English</option>
          </select>
        </label>
        <label>
          {t.provider}
          <select value={provider} onChange={(e) => edit(setProvider)(e.target.value as ProviderId)}>
            {PROVIDERS.map((id) => (
              <option key={id} value={id}>
                {PROVIDER_NAMES[id]}
              </option>
            ))}
          </select>
        </label>
        {missing && <p className="muted">{t.programMissing(PROVIDER_NAMES[provider])}</p>}
        <label>
          {t.glossary}
          <textarea
            rows={4}
            value={glossary}
            onChange={(e) => edit(setGlossary)(e.target.value)}
            aria-describedby="glossary-hint"
          />
        </label>
        <p className="muted" id="glossary-hint">
          {t.glossaryHint}
        </p>
        <button type="submit">{t.save}</button>
        <p className="muted" role="status">
          {saved ? t.saved : ""}
        </p>
        {error && <ErrorNote code={error} />}
      </form>
    </details>
  );
}
