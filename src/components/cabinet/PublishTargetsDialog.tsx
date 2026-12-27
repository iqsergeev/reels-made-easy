import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { LoaderCircle } from "lucide-react";
import { Button, cabinetCtaClass } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useT } from "@/lib/cabinet-i18n";
import {
  PUBLISH_NETWORKS,
  defaultPublishTargets,
  type ConnectedNetworks,
  type PublishNetwork,
} from "@/lib/publish-targets";
import { availableAccountTargets, availablePublishTargets, type PlatformPublication } from "@/lib/publish-status";
import { publicationMatchesAccount, type SocialAccountItem } from "@/lib/social-accounts";
import { usePublishAccess } from "./publish-access-context";
import type { InstagramMusicApi, MusicChoice } from "@/lib/instagram-music";
import { InstagramMusicPicker } from "./InstagramMusicPicker";
import { InstagramReelsModePicker } from "./InstagramReelsModePicker";
import type { InstagramReelsSetting } from "@/lib/instagram-trial";
import { accountCovered, addonPrice, withoutLocked } from "@/lib/account-addons";
import { useLang } from "@/lib/i18n";

const EMPTY_PUBLICATIONS: PlatformPublication[] = [];
const EMPTY_ACCOUNTS: SocialAccountItem[] = [];
const NO_LOCKED: PublishNetwork[] = [];

const networkTitle = (t: ReturnType<typeof useT>, network: PublishNetwork) =>
  network === "instagram"
    ? t.calendar.networkInstagram
    : network === "facebook"
      ? t.calendar.networkFacebook
      : t.calendar.networkTiktok;

/** Страница Facebook - по названию, остальные - @username. */
const handle = (network: PublishNetwork, username: string) => (network === "facebook" ? username : `@${username}`);

/**
 * Выбор сетей для публикации: подключённые отмечены, остальные нельзя выбрать
 * и ведут в «Профиль».
 */
export function PublishTargetsDialog({
  open,
  onOpenChange,
  connected,
  busy = false,
  error = null,
  publications = EMPTY_PUBLICATIONS,
  onConfirm,
  onOpenProfile,
  music,
  musicNeedFacebook = false,
  reelsDefault,
  locked = NO_LOCKED,
  title,
  confirmLabel,
  allowEmpty = false,
  emptyHint,
  children,
  allowScheduled = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  connected: ConnectedNetworks;
  /** Уже занятые сети (опубликованы / в очереди) нельзя выбрать снова. */
  publications?: PlatformPublication[];
  /** Кнопка всегда «Опубликовать сейчас»; слот уходит в очередь сам, без этого диалога. */
  mode: "now" | "schedule";
  busy?: boolean;
  error?: string | null;
  /** Второй аргумент - трек для Instagram, только если его выбрали; третий - режим Reels, если есть блок выбора. */
  onConfirm: (
    platforms: PublishNetwork[],
    music?: MusicChoice,
    reels?: InstagramReelsSetting,
    /** Отмеченные аккаунты, когда у сети их несколько (0046). */
    accountIds?: string[],
  ) => void;
  onOpenProfile?: () => void;
  /** Музыка из каталога Instagram. Без неё блока «Музыка» нет. */
  music?: InstagramMusicApi;
  /** Публикация ответила: для музыки нужен вход через Facebook. */
  musicNeedFacebook?: boolean;
  /** Режим Reels по умолчанию из «Профиля»: в окне можно поменять для этой публикации. Без него блока нет. */
  reelsDefault?: InstagramReelsSetting;
  /** Подключённые сети без доплаты за аккаунт: видны, но выбрать нельзя. */
  locked?: PublishNetwork[];
  /** Заголовок окна; по умолчанию «Куда опубликовать». */
  title?: string;
  /** Текст кнопки; по умолчанию «Опубликовать сейчас». */
  confirmLabel?: string;
  /** Можно подтвердить без сетей (например, «В календарь» без публикации). */
  allowEmpty?: boolean;
  /** Подсказка, когда ни одна сеть не отмечена и allowEmpty. */
  emptyHint?: string;
  /** Блок над списком сетей (например, выбор дня и времени). */
  children?: ReactNode;
  /**
   * Загруженный MP4 уже в очереди сети: сети «в очереди» можно выбрать для «Опубликовать сейчас»
   * (поставленный пост снимается перед немедленной публикацией). Вышедшие и выходящие остаются занятыми.
   */
  allowScheduled?: boolean;
}) {
  const t = useT();
  const { lang } = useLang();
  const openConnected = useMemo(() => withoutLocked(connected, locked) as ConnectedNetworks, [connected, locked]);
  const blocking = useMemo(
    () => (allowScheduled ? publications.filter((row) => row.status !== "scheduled") : publications),
    [allowScheduled, publications],
  );
  const openTargets = availablePublishTargets(openConnected, blocking);
  const [selected, setSelected] = useState<PublishNetwork[]>(() => defaultPublishTargets(openConnected).filter((n) => openTargets.includes(n)));

  // Несколько аккаунтов Instagram или TikTok (0046): выбор по аккаунтам, а не по сетям.
  const access = usePublishAccess();
  const socialAccounts = access.socialAccounts ?? EMPTY_ACCOUNTS;
  const multiMode = useMemo(
    () =>
      (["instagram", "tiktok"] as const).some(
        (network) => socialAccounts.filter((acc) => acc.platform === network).length > 1,
      ),
    [socialAccounts],
  );
  const accountRows = useMemo(
    () => (multiMode ? socialAccounts.filter((acc) => Boolean(connected[acc.platform])) : EMPTY_ACCOUNTS),
    [multiMode, socialAccounts, connected],
  );
  const accountState = (acc: SocialAccountItem) => {
    const pub = publications.find((row) => publicationMatchesAccount(row, acc));
    const taken = Boolean(
      pub &&
        (pub.status === "published" ||
          pub.status === "publishing" ||
          (pub.status === "scheduled" && !allowScheduled)),
    );
    const isLocked = !accountCovered(access, acc.id);
    return { pub, taken, isLocked, enabled: !taken && !isLocked };
  };
  const freeAccountIds = () =>
    availableAccountTargets(accountRows, blocking)
      .filter((acc) => accountCovered(access, acc.id))
      .map((acc) => acc.id);
  const [selectedAccounts, setSelectedAccounts] = useState<string[]>(freeAccountIds);
  const wasOpenRef = useRef(open);
  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (justOpened) {
      setSelectedAccounts(freeAccountIds());
      setSelected(availablePublishTargets(openConnected, blocking));
      setReels(reelsDefault);
    } else if (open) {
      // Пока окно открыто, фоновое обновление publications/accountRows НЕ сбрасывает выбор пользователя:
      // только убираем аккаунты/сети, которые стали недоступны.
      const allowedIds = new Set(freeAccountIds());
      setSelectedAccounts((cur) => cur.filter((id) => allowedIds.has(id)));
      const allowedNets = new Set(availablePublishTargets(openConnected, blocking));
      setSelected((cur) => cur.filter((net) => allowedNets.has(net)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, accountRows, publications, openConnected, reelsDefault]);
  const toggleAccount = (id: string, on: boolean) =>
    setSelectedAccounts((cur) => (on ? [...new Set([...cur, id])] : cur.filter((item) => item !== id)));
  const multiNetworks: PublishNetwork[] = multiMode
    ? [
        ...new Set([
          ...accountRows.filter((acc) => selectedAccounts.includes(acc.id)).map((acc) => acc.platform),
          ...selected.filter((network) => network === "facebook"),
        ]),
      ]
    : selected;

  const [track, setTrack] = useState<MusicChoice | null>(null);
  const [reels, setReels] = useState<InstagramReelsSetting | undefined>(reelsDefault);

  useEffect(() => {
    if (!open) setTrack(null);
  }, [open]);

  const withInstagram = multiNetworks.includes("instagram");

  const toggle = (network: PublishNetwork, on: boolean) => {
    if (!openConnected[network] || !openTargets.includes(network)) return;
    setSelected((cur) => (on ? [...new Set([...cur, network])] : cur.filter((item) => item !== network)));
  };

  const chosenAccounts = useMemo(
    () =>
      multiMode
        ? accountRows.filter((acc) => selectedAccounts.includes(acc.id) && accountState(acc).enabled)
        : socialAccounts.filter((acc) => selected.includes(acc.platform) && accountCovered(access, acc.id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [multiMode, accountRows, selectedAccounts, socialAccounts, selected, access, publications, allowScheduled],
  );
  const previewTargets = useMemo(() => {
    const rows: { key: string; platform: PublishNetwork; label: string; accountId?: string }[] = [];
    if (multiMode) {
      for (const acc of chosenAccounts) {
        rows.push({
          key: acc.platform + ":" + acc.id,
          platform: acc.platform,
          label: handle(acc.platform, acc.username || acc.id),
          accountId: acc.id,
        });
      }
      if (selected.includes("facebook") && openConnected.facebook && openTargets.includes("facebook")) {
        rows.push({
          key: "facebook",
          platform: "facebook",
          label: handle("facebook", openConnected.facebook.username),
        });
      }
    } else {
      for (const network of selected) {
        const netAcc = openConnected[network];
        if (!netAcc || !openTargets.includes(network)) continue;
        const matched = socialAccounts.find((acc) => acc.platform === network && accountCovered(access, acc.id));
        rows.push({
          key: matched ? network + ":" + matched.id : network,
          platform: network,
          label: handle(network, matched?.username || netAcc.username),
          ...(matched ? { accountId: matched.id } : {}),
        });
      }
    }
    return rows;
  }, [multiMode, chosenAccounts, selected, openConnected, openTargets, socialAccounts, access]);

  const canSubmit = (allowEmpty || (multiMode ? previewTargets.length > 0 : multiNetworks.length > 0)) && !busy;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-1.5rem)] w-[min(calc(100vw-1.5rem),420px)] max-w-none gap-4 overflow-x-hidden overflow-y-auto overscroll-contain p-4 min-[400px]:p-5" aria-describedby={undefined}>
        <DialogTitle className="min-w-0 break-words pr-6 text-[17px] font-semibold leading-tight">{title ?? t.calendar.publishWhere}</DialogTitle>
        {children}
        <div className="flex min-w-0 flex-col gap-3">
          {/* Facebook показываем, только если страница подключена: у большинства её нет. */}
          {accountRows.map((acc) => {
            const state = accountState(acc);
            const checked = state.enabled && selectedAccounts.includes(acc.id);
            const id = `publish-account-${acc.id}`;
            return (
              <label
                key={acc.id}
                htmlFor={id}
                data-testid={`publish-account-${acc.platform}`}
                className="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-card p-3 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-70"
              >
                <Checkbox
                  id={id}
                  checked={checked}
                  disabled={!state.enabled || busy}
                  onCheckedChange={(value) => toggleAccount(acc.id, value === true)}
                  className="mt-0.5"
                />
                <span className="min-w-0 flex-1 text-sm">
                  <span className="block text-[15px] font-semibold">{networkTitle(t, acc.platform)}</span>
                  <span className="mt-0.5 block break-all text-muted-foreground">
                    {handle(acc.platform, acc.username || acc.id)}
                    {state.isLocked && !state.taken
                      ? ` · ${t.addons.dialogLocked(addonPrice(lang))}`
                      : state.taken
                        ? ` · ${state.pub?.status === "published" ? t.calendar.alreadyPublished : state.pub?.status === "publishing" ? t.calendar.alreadyPublishing : t.calendar.alreadyScheduled}`
                        : ""}
                  </span>
                </span>
              </label>
            );
          })}
          {PUBLISH_NETWORKS.filter(
            (network) =>
              (network !== "facebook" || Boolean(connected.facebook)) &&
              !(multiMode && network !== "facebook" && accountRows.some((acc) => acc.platform === network)),
          ).map((network) => {
            const account = connected[network] ?? null;
            const pub = publications.find((row) => row.platform === network);
            const taken = Boolean(
      pub &&
        (pub.status === "published" ||
          pub.status === "publishing" ||
          (pub.status === "scheduled" && !allowScheduled)),
    );
            const isLocked = locked.includes(network);
            const enabled = Boolean(account) && !taken && !isLocked;
            const checked = enabled && selected.includes(network);
            const id = `publish-${network}`;
            return (
              <label
                key={network}
                htmlFor={id}
                className="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-card p-3 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-70"
              >
                <Checkbox
                  id={id}
                  checked={checked}
                  disabled={!enabled || busy}
                  onCheckedChange={(value) => toggle(network, value === true)}
                  className="mt-0.5"
                />
                <span className="min-w-0 flex-1 text-sm">
                  <span className="block text-[15px] font-semibold">{networkTitle(t, network)}</span>
                  {account && isLocked && !taken ? (
                    <span className="mt-0.5 block text-muted-foreground" data-testid={`publish-locked-${network}`}>
                      {handle(network, account.username)} · {t.addons.dialogLocked(addonPrice(lang))}
                    </span>
                  ) : account && taken ? (
                    <span className="mt-0.5 block text-muted-foreground">
                      {handle(network, account.username)} · {pub?.status === "published" ? t.calendar.alreadyPublished : pub?.status === "publishing" ? t.calendar.alreadyPublishing : t.calendar.alreadyScheduled}
                    </span>
                  ) : enabled ? (
                    <span className="mt-0.5 block break-all text-muted-foreground">{handle(network, account!.username)}</span>
                  ) : (
                    <span className="mt-0.5 block text-muted-foreground">{t.calendar.publishNeedNetwork}</span>
                  )}
                </span>
              </label>
            );
          })}
        </div>
        {reels && withInstagram && (
          <div className="flex min-w-0 flex-col gap-2" data-testid="publish-reels-mode">
            <span className="text-[15px] font-semibold">{t.reelsMode.dialogTitle}</span>
            <InstagramReelsModePicker value={reels} onChange={setReels} disabled={busy} idPrefix="publish" compact />
          </div>
        )}
        {music && withInstagram && (
          <InstagramMusicPicker api={music} value={track} onChange={setTrack} disabled={busy} needFacebook={musicNeedFacebook} tiktokToo={multiNetworks.includes("tiktok")} />
        )}
        {!connected.instagram && !connected.tiktok && onOpenProfile && (
          <Button type="button" variant="outline" className="w-full" onClick={onOpenProfile}>
            {t.profile.toInstagram}
          </Button>
        )}
        {allowEmpty && emptyHint && multiNetworks.length === 0 && (
          <p className="text-[13px] leading-snug text-muted-foreground">{emptyHint}</p>
        )}
        {previewTargets.length > 0 && (
          <div
            data-testid="publish-recipients-preview"
            className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-[12px] leading-snug text-muted-foreground"
          >
            <div className="font-medium text-foreground">
              {lang === "en" ? "Publish targets" : "Куда уйдёт публикация"}
            </div>
            <ul className="mt-1 flex flex-col gap-0.5">
              {previewTargets.map((item) => {
                const modeLabel =
                  item.platform === "instagram" && reels
                    ? reels.mode === "trial"
                      ? lang === "en"
                        ? "Trial"
                        : "Пробный"
                      : lang === "en"
                        ? "Feed"
                        : "В ленту"
                    : null;
                return (
                  <li key={item.key} className="break-all text-foreground">
                    {item.label +
                      " - " +
                      networkTitle(t, item.platform) +
                      (modeLabel ? " (" + modeLabel + ")" : "") +
                      (item.accountId ? " · ID: " + item.accountId : "")}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <Button
          type="button"
          variant="hero"
          size="lg"
          className={`w-full ${cabinetCtaClass}`}
          disabled={!canSubmit}
          onClick={() => {
            const reelsChoice = reels && withInstagram ? reels : undefined;
            const trackChoice = music && withInstagram && track ? track : undefined;
            if (multiMode) {
              const ids = chosenAccounts.map((acc) => acc.id);
              onConfirm(multiNetworks, trackChoice, reelsChoice, ids);
            } else if (chosenAccounts.length > 0) {
              const ids = chosenAccounts.map((acc) => acc.id);
              onConfirm(selected, trackChoice, reelsChoice, ids);
            } else if (reelsChoice) onConfirm(selected, trackChoice, reelsChoice);
            else if (trackChoice) onConfirm(selected, trackChoice);
            else onConfirm(selected);
          }}
        >
          {busy && <LoaderCircle className="animate-spin" aria-hidden="true" />}
          {confirmLabel ?? t.calendar.publishNow}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
