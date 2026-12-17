import { useEffect, useRef } from "react";

/** Guarda un valor un momento después del último cambio, o al salir del campo, para no mandar uno por tecla. */
export function useDelayed<T>(commit: (value: T) => void, ms = 600) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pending = useRef<{ value: T } | null>(null);
  const latest = useRef(commit);
  latest.current = commit;
  const flush = () => {
    clearTimeout(timer.current);
    const next = pending.current;
    pending.current = null;
    if (next) latest.current(next.value);
  };
  useEffect(() => flush, []); // eslint-disable-line -- al desmontar se guarda lo pendiente
  return {
    schedule: (value: T) => {
      pending.current = { value };
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, ms);
    },
    flush,
  };
}
