import { useT } from "@/lib/cabinet-i18n";
import { AutopilotMusicSettings } from "./AutopilotMusicSettings";
import { ReelsModeToggle } from "./ReelsModeToggle";

/**
 * Раздел «Режимы»: переключатели «Режим Reels» и «Музыка автопилота».
 * «Направление» и «Кодовые слова» - отдельные пункты группы «Настройки».
 * Почта, подписка, соцсети и выход живут в «Мой аккаунт» (меню профиля внизу панели).
 */
export function CabinetProfile() {
  const t = useT();
  return (
    <div data-testid="cabinet-profile" className="mx-auto w-full max-w-[760px]">
      <h1 className="text-[32px] leading-tight">{t.profile.title}</h1>

      <section
        className="mt-6 rounded-2xl border border-border bg-card p-4"
        data-testid="profile-reels-mode"
      >
        <ReelsModeToggle idPrefix="profile" />
      </section>

      <section
        className="mt-5 rounded-2xl border border-border bg-card p-4"
        data-testid="profile-autopilot-music"
      >
        <AutopilotMusicSettings />
      </section>
    </div>
  );
}
