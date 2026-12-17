import { DEMO_VIDEOS } from "./demo-limit";
/** Тариф аккаунта.
 *
 *  Демо открыто всем, кто зарегистрировался: человек проходит весь путь
 *  на своих видео и получает три ролика с водяным знаком. Полная партия
 *  без знака — по подписке.
 *
 *  Профиль обновляется защищённым вебхуком lava.top. Истёкшая или отменённая
 *  подписка не открывает доступ, даже если дата окончания ещё в будущем.
 */
import { supabase } from "@/integrations/supabase/client";
import { getAuthUser } from "@/lib/auth-user";
import { hasActiveSubscription } from "./subscription";
import { INTERNATIONAL_SUBSCRIPTION_PRICE_NOTICE, LAUNCH_SUBSCRIPTION_RUB } from "./production-launch";
import type { Lang } from "./i18n";

export type Plan = "demo" | "active";

/** Сколько роликов отдаём в демо. */
export const DEMO_REELS = DEMO_VIDEOS;

/** Цена подписки. Держать в соответствии с офертой в lava.top. */
export const SUBSCRIPTION_PRICE = LAUNCH_SUBSCRIPTION_RUB.backings;

/** Display only verified local prices; international checkout is not available yet. */
export function subscriptionPrice(lang: Lang): string {
  return lang === "en" ? INTERNATIONAL_SUBSCRIPTION_PRICE_NOTICE : SUBSCRIPTION_PRICE;
}

export async function currentPlan(): Promise<Plan> {
  const { data } = await getAuthUser(supabase);
  if (!data.user) return "demo";
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("subscription_status, subscription_expires_at")
    .eq("user_id", data.user.id)
    .maybeSingle();
  if (error) return "demo";
  return hasActiveSubscription(profile) ? "active" : "demo";
}
