import { useT } from "@/lib/cabinet-i18n";
import { AutopilotMusicSettings } from "./AutopilotMusicSettings";
import { ReelsModeToggle } from "./ReelsModeToggle";
import { NicheCard } from "./NicheCard";
import type { Brief } from "@/lib/cabinet-content";

/**
 * Раздел «Режимы» (бывший «Профиль»): заголовок, «Направление» (то же окно DirectionDialog, что в «Цеху»),
 * «Режим Reels» и «Музыка автопилота».
 * Те же переключатели и то же сохранение, что в панели автопилота. Почта, подписка, соцсети
 * и выход живут в «Мой аккаунт» (окно из меню профиля внизу боковой панели).
 */
export function CabinetProfile({
  brief,
  onBriefChange,
}: {
  brief?: Brief;
  onBriefChange?: (patch: Partial<Brief>) => void;
} = {}) {
  const t = useT();
  return (
    <div data-testid="cabinet-profile" className="mx-auto w-full max-w-[760px]">
      <h1 className="text-[32px] leading-tight">{t.profile.title}</h1>

      {brief && onBriefChange && (
        <div className="mt-6 [&>section]:mb-0 [&>section]:max-w-none">
          <NicheCard brief={brief} onChange={onBriefChange} />
        </div>
      )}

      <section className="mt-6 rounded-2xl border border-border bg-card p-4" data-testid="profile-reels-mode">
        <ReelsModeToggle idPrefix="profile" />
      </section>

      <section className="mt-5 rounded-2xl border border-border bg-card p-4" data-testid="profile-autopilot-music">
        <AutopilotMusicSettings />
      </section>
    </div>
  );
}
