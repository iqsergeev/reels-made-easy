import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { CabinetLangSync } from "@/components/cabinet/LanguageSettings";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/login" });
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
