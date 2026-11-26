import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { resolveAuthGate } from "@/lib/auth-gate";
import { CabinetLangSync } from "@/components/cabinet/LanguageSettings";
import { BootLoader } from "@/components/cabinet/BootLoader";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  pendingComponent: BootLoader,
  beforeLoad: async () => {
    // На вход — только если сессии точно нет; сетевой сбой getUser() не выкидывает.
    if ((await resolveAuthGate(supabase)) === "out") throw redirect({ to: "/login" });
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
