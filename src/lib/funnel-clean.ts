/**
 * Ролики из воронки нового пользователя собираются без водяного знака демо:
 * человек сразу может сохранить и выложить их. Остальные демо-ролики кабинета - с ним.
 *
 * Без миграции: подложки воронки лежат в папке <user_id>/funnel/ (копия уже
 * использованной - в <user_id>/reach/funnel-…). Сервер при выдаче сборки воркеру
 * снимает знак, только если все подложки сборки из воронки, это не охватный ролик
 * и до неё у человека не было ни одной сборки, кроме упавших.
 */
import { safeFileName } from "./reach-section";

export const FUNNEL_FOLDER = "funnel";

export function funnelBackingPath(userId: string, key: string, fileName: string): string {
  return `${userId}/${FUNNEL_FOLDER}/${key}-${safeFileName(fileName)}`;
}

/** Ключ копии для уже использованной подложки воронки: метка сохраняется. */
export function funnelCopyKey(key = crypto.randomUUID().slice(0, 8)): string {
  return `${FUNNEL_FOLDER}-${key}`;
}

export function isFunnelSourcePath(userId: string, path: string): boolean {
  if (!userId || path.includes("..")) return false;
  return path.startsWith(`${userId}/${FUNNEL_FOLDER}/`) || path.startsWith(`${userId}/reach/${FUNNEL_FOLDER}-`);
}

/** Собирать ли сборку без водяного знака демо. */
export function isCleanFunnelBatch(args: {
  userId: string;
  kind: string | null | undefined;
  paths: readonly string[];
  /** Сборок пользователя до этой (кроме упавших). */
  earlierBatches: number;
}): boolean {
  if ((args.kind ?? "standard") === "reach") return false;
  if (!args.paths.length || args.earlierBatches > 0) return false;
  return args.paths.every((p) => isFunnelSourcePath(args.userId, p));
}
