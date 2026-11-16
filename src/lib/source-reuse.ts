// Повторное использование подложки в «Роликах из галереи».
// reel_batch_assets.object_path уникален, поэтому подложку, которая уже была в ролике
// (или выбрана дважды за раз), сервер копирует в служебную папку reach/, как в охватных.
// Копии не попадают в «Ваши подложки»: список их отсеивает (src/lib/reach-section.ts).
import { reachBackingCopyPath } from "./reach-section";

/** Пути, которые нельзя вставить как есть: уже заняты или повторяются в этом запросе. */
export function pathsNeedingCopy(paths: readonly string[], usedPaths: Iterable<string>): Set<number> {
  const taken = new Set(usedPaths);
  const out = new Set<number>();
  paths.forEach((path, i) => {
    if (taken.has(path)) out.add(i);
    else taken.add(path);
  });
  return out;
}

export function sourceCopyPath(userId: string, fileName: string, key = crypto.randomUUID().slice(0, 8)): string {
  return reachBackingCopyPath(userId, key, fileName);
}
