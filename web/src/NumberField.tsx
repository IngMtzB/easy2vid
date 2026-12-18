import { useState } from "react";

/** Un número que se guarda al salir del campo o con Enter, no a cada tecla. */
export function NumberField({
  label,
  hint,
  value,
  min,
  max,
  onCommit,
}: {
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  onCommit: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    const n = Number(draft);
    setDraft(null);
    if (draft !== null && Number.isFinite(n) && n >= min && n <= max && n !== value) onCommit(n);
  };
  return (
    <label className="field">
      {label}
      <input
        type="number"
        min={min}
        max={max}
        step={0.05}
        value={draft ?? value}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && commit()}
      />
      {hint && <span className="muted">{hint}</span>}
    </label>
  );
}
