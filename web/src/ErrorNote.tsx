import { type ErrorKey, useT } from "./i18n.ts";

export function ErrorNote({ code, detail, onRetry }: { code: ErrorKey; detail?: string; onRetry?: () => void }) {
  const t = useT();
  return (
    <div className="error" role="alert">
      <p>{t.errors[code]}</p>
      {detail && (
        <details>
          <summary>{t.details}</summary>
          <pre>{detail}</pre>
        </details>
      )}
      {onRetry && (
        <button type="button" onClick={onRetry}>
          {t.retry}
        </button>
      )}
    </div>
  );
}
