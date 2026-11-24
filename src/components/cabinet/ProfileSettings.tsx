import { Lead } from "./ChoiceChip";
import { NicheCard } from "./NicheCard";
import { SocialNetworksCard } from "./SocialNetworksCard";
import { ReferralCard } from "./ReferralCard";
import { AutopilotPanel, type AutopilotPanelState } from "./AutopilotPanel";
import { useT } from "@/lib/cabinet-i18n";
import { profileAnchor } from "@/lib/profile-sections";
import type { Brief } from "@/lib/cabinet-content";
import type { SocialAccountState, SocialAddonState } from "@/lib/social-networks";

export type ProfileSettingsProps = {
  brief: Brief;
  onBriefChange: (patch: Partial<Brief>) => void;
  onBriefSave: () => void;
  /** Instagram через Zernio: @username или пусто. */
  username: string;
  /** TikTok: только отображение @username, без подключения и автопубликации. */
  tiktokUsername?: string;
  autopostActive: boolean;
  igBusy?: boolean;
  igError?: "connect" | "disconnect" | null;
  /** Точный текст ошибки Instagram (уже подключён, лимит…). */
  igErrorText?: string | null;
  /** TikTok и страница Facebook: состояние ряда целиком (имя, «Отключить», ошибки). */
  tiktok?: SocialAccountState;
  facebook?: SocialAccountState;
  onConnect: () => void;
  onDisconnect: () => void;
  /** Музыка из каталога Instagram (проба каталога Zernio). null - неизвестно или не подключён. */
  igMusicAccess?: "available" | "needs_facebook" | null;
  /** «Переподключить через Facebook» - нужно для музыки из каталога Instagram. */
  onReconnectFacebook?: () => void;
  /** Доплата за аккаунт автопубликации включена: подсказка о цене под «Соцсетями». */
  addonsEnforced?: boolean;
  /** Доплата за Instagram: статус и «Оплатить автопубликацию». */
  igAddon?: SocialAddonState | undefined;
  /** «Выбрать тариф» в «Соцсетях», пока подписки нет и подключать сети нельзя. */
  onOpenPlan?: () => void;
  /** false - не грузить реферальный блок (тесты без сервера). */
  showReferral?: boolean;
  /** Карточка автопилота, режима Reels и музыки - в самом верху «Профиля». */
  autopilot?: (AutopilotPanelState & { onToggle: (enabled: boolean) => void; onUploadMore?: () => void }) | undefined;
};

/**
 * Вкладка «Профиль»: сначала автопилот (режим Reels и музыка), затем ниша, соцсети и реферальная ссылка. Тариф и оплата - экран «Подписка» (меню аккаунта).
 * Язык, почта, пароль и документы - в «Аккаунте» (CabinetSettings), вход из меню кружка в шапке.
 * «Студия» - сборка роликов, «Календарь» - готовые ролики.
 */
export function ProfileSettings(p: ProfileSettingsProps) {
  const t = useT();

  return (
    <>
      <h1 className="text-[32px] leading-tight">{t.profile.title}</h1>
      {p.autopilot?.available && (
        <section
          id={profileAnchor("autopilot")}
          aria-label={t.backings.autopilot}
          className="mt-5 max-w-[760px] scroll-mt-20 rounded-2xl border border-border bg-card p-4"
          data-testid="profile-autopilot"
        >
          <AutopilotPanel
            state={p.autopilot}
            onToggle={p.autopilot.onToggle}
            onUploadMore={p.autopilot.onUploadMore}
            onOpenPlan={p.onOpenPlan}
          />
        </section>
      )}
      <Lead>{t.profile.lead}</Lead>

      <div id={profileAnchor("niche")} className="mt-7 scroll-mt-20">
        <NicheCard brief={p.brief} onChange={p.onBriefChange} onSave={p.onBriefSave} />
      </div>

      <SocialNetworksCard
        accounts={{
          instagram: {
            username: p.username,
            busy: p.igBusy ?? false,
            error: p.igError ?? null,
            errorText: p.igErrorText ?? null,
            onConnect: p.onConnect,
            onDisconnect: p.onDisconnect,
            connectEnabled: p.autopostActive,
            musicAccess: p.igMusicAccess ?? null,
            ...(p.onReconnectFacebook ? { onReconnectFacebook: p.onReconnectFacebook } : {}),
            ...(p.igAddon ? { addon: p.igAddon } : {}),
          },
          tiktok: p.tiktok ?? { username: p.tiktokUsername ?? "" },
          ...(p.facebook ? { facebook: p.facebook } : {}),
        }}
        addonsEnforced={Boolean(p.addonsEnforced)}
        {...(!p.autopostActive && p.onOpenPlan ? { onOpenPlan: p.onOpenPlan } : {})}
      />

      {/* Реферальная ссылка - только у тех, кому её включили; у остальных блока нет. */}
      {p.showReferral !== false && <ReferralCard />}
    </>
  );
}
