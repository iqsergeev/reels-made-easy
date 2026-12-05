import { useEffect, useState } from "react";

/**
 * Флаг «идёт работа» для индикатора: включается сразу, а гаснет не раньше чем через holdMs.
 * Так спиннер не мигает между соседними загрузками (один файл закончился, следующий ещё стартует).
 */
export function useHeldFlag(value: boolean, holdMs = 600): boolean {
  const [held, setHeld] = useState(value);
  useEffect(() => {
    if (value) {
      setHeld(true);
      return;
    }
    const id = setTimeout(() => setHeld(false), holdMs);
    return () => clearTimeout(id);
  }, [value, holdMs]);
  return value || held;
}
