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
import { hasActiveSubscription } from "./subscription";

export type Plan = "demo" | "active";

/** Сколько роликов отдаём в демо. */
export const DEMO_REELS = 3;

/** Цена подписки. Держать в соответствии с офертой в lava.top. */
export const SUBSCRIPTION_PRICE = "1 590 ₽";

export async function currentPlan(): Promise<Plan> {
  const { data } = await supabase.auth.getUser();
  if (!data.user) return "demo";
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("subscription_status, subscription_expires_at")
    .eq("user_id", data.user.id)
    .maybeSingle();
  if (error) return "demo";
  return hasActiveSubscription(profile) ? "active" : "demo";
}
