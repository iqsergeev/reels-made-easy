import { ChevronRight, Settings } from "lucide-react";
import { Lead } from "./ChoiceChip";
import { NicheCard } from "./NicheCard";
import { SocialNetworksCard } from "./SocialNetworksCard";
import { ReferralCard } from "./ReferralCard";
import { useT } from "@/lib/cabinet-i18n";
import { profileAnchor } from "@/lib/profile-sections";
import type { Brief } from "@/lib/cabinet-content";
import type { SocialAccountState } from "@/lib/social-networks";

const card = "rounded-lg border border-border bg-card p-4 sm:p-5";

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
  /** Ссылка внизу вкладки: «Настройки аккаунта» (язык, почта, пароль, документы). */
  onOpenAccountSettings?: () => void;
  /** false - не грузить реферальный блок (тесты без сервера). */
  showReferral?: boolean;
};

/**
 * Вкладка «Профиль»: ниша, соцсети и реферальная ссылка. Тариф и оплата - экран «Подписка» (меню аккаунта).
 * Язык, почта, пароль и документы — в «Настройках аккаунта» (CabinetSettings), сюда
 * ведёт только ссылка внизу. «Студия» — сборка роликов, «Календарь» — готовые ролики.
 */
export function ProfileSettings(p: ProfileSettingsProps) {
  const t = useT();

  return (
    <>
      <h1 className="text-[32px] leading-tight">{t.profile.title}</h1>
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
          },
          tiktok: p.tiktok ?? { username: p.tiktokUsername ?? "" },
          ...(p.facebook ? { facebook: p.facebook } : {}),
        }}
      />

      {/* Реферальная ссылка - только у тех, кому её включили; у остальных блока нет. */}
      {p.showReferral !== false && <ReferralCard />}

      {p.onOpenAccountSettings && (
        <button
          type="button"
          onClick={p.onOpenAccountSettings}
          className={`flex w-full max-w-[720px] cursor-pointer items-center gap-3 text-left transition-colors hover:border-input ${card}`}
        >
          <Settings className="size-5 shrink-0 text-brand" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold">{t.settings.title}</span>
            <span className="block text-sm text-muted-foreground">{t.settings.lead}</span>
          </span>
          <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
        </button>
      )}
    </>
  );
}
