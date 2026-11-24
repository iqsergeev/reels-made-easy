import { createContext, useContext } from "react";
import type { PublishAccess } from "@/lib/account-addons";
import type { PublishNetwork } from "@/lib/publish-targets";
import type { SocialAccountItem } from "@/lib/social-accounts";

/** Доплата за аккаунт автопубликации: что оплачено и куда вести за оплатой. */
export type PublishAccessUi = PublishAccess & {
  /** Открыть «Соцсети» в «Профиле» у нужного аккаунта. */
  onOpenAddons?: (network: PublishNetwork) => void;
  /** Все аккаунты Instagram и TikTok (0046): в окне «Опубликовать» - выбор по аккаунтам. */
  socialAccounts?: SocialAccountItem[];
};

export const PublishAccessContext = createContext<PublishAccessUi>({
  enforced: false,
  accounts: {},
});

export function usePublishAccess(): PublishAccessUi {
  return useContext(PublishAccessContext);
}
