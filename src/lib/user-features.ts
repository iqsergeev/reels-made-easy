/**
 * Флаги доступа пользователя (user_features, миграция 0028).
 * reach - раздел «Охватные ролики» (пока только владелец), admin - функции владельца.
 */
export type UserFeatures = { reach: boolean; admin: boolean };

export const NO_FEATURES: UserFeatures = { reach: false, admin: false };

type FeaturesDb = {
  from: (table: "user_features") => {
    select: (cols: string) => {
      eq: (col: string, value: string) => {
        maybeSingle: () => PromiseLike<{
          data: { is_admin: boolean; reach_reels: boolean } | null;
          error: { code?: string; message?: string } | null;
        }>;
      };
    };
  };
};

/** Своя строка флагов через RLS. Нет строки или сбой - всё выключено (закрыто по умолчанию). */
export async function loadUserFeatures(db: unknown, userId: string): Promise<UserFeatures> {
  try {
    const { data, error } = await (db as FeaturesDb)
      .from("user_features")
      .select("is_admin, reach_reels")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) {
      console.error("user features failed", error);
      return NO_FEATURES;
    }
    return { reach: Boolean(data?.reach_reels), admin: Boolean(data?.is_admin) };
  } catch (e) {
    console.error("user features failed", e);
    return NO_FEATURES;
  }
}

/** Режим «Смотреть как пользователь» (только у админа, только в браузере). */
export const VIEW_AS_USER_KEY = "reels.viewAsUser";
export type ViewAsMode = "off" | "user" | "user-nosub";

export function parseViewAs(raw: string | null | undefined): ViewAsMode {
  return raw === "user" || raw === "user-nosub" ? raw : "off";
}

/** Что видит кабинет: в режиме просмотра админ выглядит как обычный пользователь. */
export function effectiveFeatures(real: UserFeatures, mode: ViewAsMode): UserFeatures {
  if (!real.admin || mode === "off") return real;
  return NO_FEATURES;
}
