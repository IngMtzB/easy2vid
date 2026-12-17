import { useEffect, useState, useSyncExternalStore } from "react";
import type { Health } from "../../shared/api.ts";
import { api } from "./api.ts";
import { initialLang, type Lang, LangContext, MESSAGES, rememberLang } from "./i18n.ts";
import { ProjectList } from "./ProjectList.tsx";
import { ProjectView } from "./ProjectView.tsx";

const onHashChange = (notify: () => void) => {
  addEventListener("hashchange", notify);
  return () => removeEventListener("hashchange", notify);
};

export function App() {
  const [lang, setLang] = useState(initialLang);
  const [health, setHealth] = useState<Health | null>(null);
  const hash = useSyncExternalStore(onHashChange, () => location.hash);
  const route = hash.match(/^#\/projects\/([0-9a-f]{16})(?:\/videos\/([0-9a-f]{16}))?$/);
  const project = route?.[1];
  const t = MESSAGES[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    api.health().then(setHealth, () => {}); // si el servidor no responde, lo dice cada pantalla
  }, []);

  const changeLang = (next: Lang) => {
    rememberLang(next);
    setLang(next);
  };

  return (
    <LangContext value={lang}>
      <header className="topbar">
        <a className="brand" href="#/">
          easy2vid
        </a>
        <label className="lang">
          <span>{t.language}</span>
          <select value={lang} onChange={(e) => changeLang(e.target.value as Lang)}>
            <option value="es">Español</option>
            <option value="en">English</option>
          </select>
        </label>
      </header>
      {health && !health.tools.ffmpeg.available && (
        <p className="banner" role="alert">
          {t.toolMissing("FFmpeg")}
        </p>
      )}
      {project ? (
        <ProjectView key={project} projectId={project} firstVideo={route?.[2] ?? null} health={health} />
      ) : (
        <ProjectList />
      )}
    </LangContext>
  );
}
