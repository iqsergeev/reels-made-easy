/** Сравнение статусов партий: лёгкий опрос обновляет кабинет целиком, только если что-то поменялось. */
export function batchStatusesChanged(current: Record<string, string>, next: Record<string, string>): boolean {
  const a = Object.keys(current);
  const b = Object.keys(next);
  if (a.length !== b.length) return true;
  for (const id of b) if (current[id] !== next[id]) return true;
  return false;
}
