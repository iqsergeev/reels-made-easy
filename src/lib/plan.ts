/** Тариф аккаунта.
 *
 *  Демо открыто всем, кто зарегистрировался: человек проходит весь путь
 *  на своих видео и получает три ролика с водяным знаком. Полная партия
 *  без знака — по подписке.
 *
 *  Признак оплаты должен жить в базе и обновляться вебхуком lava.top.
 *  Пока таблицы нет, здесь заглушка: все считаются демо. Когда Lovable
 *  заведёт профили, меняется только тело currentPlan — экраны трогать не надо.
 */
import { supabase } from "@/integrations/supabase/client";

export type Plan = "demo" | "active";

/** Сколько роликов отдаём в демо. */
export const DEMO_REELS = 3;

/** Цена подписки. Держать в соответствии с офертой в lava.top. */
export const SUBSCRIPTION_PRICE = "1 590 ₽";

export async function currentPlan(): Promise<Plan> {
  const { data } = await supabase.auth.getUser();
  if (!data.user) return "demo";
  // TODO(Lovable Cloud): читать профиль пользователя и возвращать "active",
  // пока подписка оплачена и не отменена.
  return "demo";
}
