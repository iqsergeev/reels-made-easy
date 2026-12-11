import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { resolveAuthGate } from "@/lib/auth-gate";
import { LINK_EXPIRED_HREF, parseAuthReturn } from "@/lib/auth-return";
import { CabinetLangSync } from "@/components/cabinet/LanguageSettings";
import { BootHold } from "@/components/cabinet/BootLoader";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  pendingComponent: BootHold,
  beforeLoad: async () => {
    // На вход — только если сессии точно нет; сетевой сбой getUser() не выкидывает.
    if ((await resolveAuthGate(supabase)) === "out") {
      // Ссылка из письма устарела (ошибка в хэше адреса): на вход с подсказкой, а не молча.
      if (typeof window !== "undefined" && parseAuthReturn(window.location.hash) === "error") {
        throw redirect({ href: LINK_EXPIRED_HREF });
      }
      throw redirect({ to: "/login" });
    }
  },
  // Язык общий с лендингом и регистрацией (cookie + LangProvider в корне).
  // CabinetLangSync подтягивает выбор, сохранённый в аккаунте.
  component: () => (
    <>
      <CabinetLangSync />
      <Outlet />
    </>
  ),
});
