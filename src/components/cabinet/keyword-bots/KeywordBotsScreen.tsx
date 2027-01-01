import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, LoaderCircle, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/cabinet-i18n";
import { useLang } from "@/lib/i18n";
import {
  botLink,
  defaultKeywordBotDraft,
  type KeywordBot,
  type KeywordBotDraft,
  syncErrorText,
} from "@/lib/keyword-bots";
import type { KeywordBotAccount } from "@/lib/keyword-bots.functions";
import { defaultKeywordBotsApi, type KeywordBotsApi } from "./api";
import { KeywordConnectCard } from "./KeywordConnectCard";
import { KeywordBotDone } from "./KeywordBotDone";
import { KeywordBotItem, type KeywordBotAction } from "./KeywordBotItem";
import { KeywordBotStats, type StatsTab } from "./KeywordBotStats";
import { KeywordBotWizard, type WizardStep } from "./KeywordBotWizard";
import { CommentAutorepliesSection } from "./CommentAutorepliesSection";

type View =
  | { kind: "list" }
  | { kind: "wizard"; botId: string | null; draft: KeywordBotDraft; step: WizardStep }
  | { kind: "done"; bot: KeywordBot }
  | { kind: "stats"; bot: KeywordBot; tab: StatsTab };

type Loaded =
  | { state: "loading" }
  | { state: "error"; notReady: boolean }
  | { state: "ready"; bots: KeywordBot[]; accounts: KeywordBotAccount[]; workshopWords: string[] };

function toDraft(bot: KeywordBot): KeywordBotDraft {
  const {
    id: _id,
    createdAt: _c,
    liveKeywords: _l,
    syncError: _s,
    synced: _y,
    summary: _m,
    ...draft
  } = bot;
  return draft;
}

/** Раздел «Кодовые слова»: список ботов, мастер, «Настройка завершена», аналитика и контакты. */
export function KeywordBotsScreen({
  onBack,
  onConnectInstagram,
  onConnectFacebook,
  api = defaultKeywordBotsApi,
}: {
  onBack?: (() => void) | undefined;
  onConnectInstagram?: (() => void) | undefined;
  onConnectFacebook?: (() => void) | undefined;
  api?: KeywordBotsApi;
}) {
  const t = useT().keywordBots;
  const { lang } = useLang();
  const [data, setData] = useState<Loaded>({ state: "loading" });
  const [view, setView] = useState<View>({ kind: "list" });
  const [sectionTab, setSectionTab] = useState<"keywords" | "autoreplies">("keywords");
  const [busy, setBusy] = useState<string | null>(null);
  const [summaryTargets, setSummaryTargets] = useState<KeywordBot[]>([]);
  const listSequence = useRef(0);

  const load = useCallback(async () => {
    const sequence = ++listSequence.current;
    setData({ state: "loading" });
    setSummaryTargets([]);
    const res = await api.list().catch(() => null);
    if (sequence !== listSequence.current) return;
    if (!res || !res.ok)
      setData({ state: "error", notReady: res?.ok === false && res.error === "not_ready" });
    else {
      setData({
        state: "ready",
        bots: res.bots,
        accounts: res.accounts,
        workshopWords: res.workshopWords,
      });
      if (res.accounts.length) setSummaryTargets(res.bots.filter((bot) => !bot.summary).slice(0, 30));
    }
  }, [api]);

  useEffect(() => {
    void load();
    return () => { listSequence.current += 1; };
  }, [load]);

  useEffect(() => {
    if (!summaryTargets.length) return;
    let cancelled = false;
    const targets = new Map(summaryTargets.map((bot) => [bot.id, bot]));
    void api.summaries([...targets.keys()]).then((entries) => {
      if (cancelled || !entries.length) return;
      const counters = new Map(entries.map(({ id, summary }) => [id, summary]));
      setData((prev) => prev.state !== "ready" ? prev : {
        ...prev,
        bots: prev.bots.map((bot) => {
          // A slow response must not reinsert or replace a deleted, edited or toggled rule.
          const summary = targets.get(bot.id) === bot ? counters.get(bot.id) : undefined;
          return summary ? { ...bot, summary } : bot;
        }),
      });
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [api, summaryTargets]);

  useEffect(() => {
    window.scrollTo?.({ top: 0 });
  }, [view.kind]);

  const ready = data.state === "ready" ? data : null;
  const replaceBot = (bot: KeywordBot) =>
    setData((prev) =>
      prev.state === "ready"
        ? {
            ...prev,
            bots: prev.bots.some((b) => b.id === bot.id)
              ? prev.bots.map((b) =>
                  b.id === bot.id ? { ...bot, summary: bot.summary ?? b.summary } : b,
                )
              : [...prev.bots, bot],
          }
        : prev,
    );

  const startNew = () => {
    if (!ready) return;
    const first = ready.accounts[0] ?? null;
    setView({
      kind: "wizard",
      botId: null,
      draft: defaultKeywordBotDraft(lang === "en" ? "en" : "ru", first, ready.workshopWords),
      step: 1,
    });
  };

  const onAction = async (bot: KeywordBot, action: KeywordBotAction) => {
    if (action === "edit")
      return setView({ kind: "wizard", botId: bot.id, draft: toDraft(bot), step: 2 });
    if (action === "settings")
      return setView({ kind: "wizard", botId: bot.id, draft: toDraft(bot), step: 1 });
    if (action === "analytics") return setView({ kind: "stats", bot, tab: "analytics" });
    if (action === "contacts") return setView({ kind: "stats", bot, tab: "contacts" });
    if (action === "link") {
      const link = botLink(bot.platform, bot.accountUsername);
      if (!link) return void toast(t.linkMissing);
      try {
        await navigator.clipboard.writeText(link);
        toast(t.linkCopied, { description: link });
      } catch {
        toast(link);
      }
      return;
    }
    if (action === "duplicate") {
      setBusy(bot.id);
      const res = await api.duplicate(bot.id, t.copySuffix).catch(() => null);
      setBusy(null);
      if (res?.ok) replaceBot(res.bot);
      else toast(t.actionError);
    }
  };

  const onRetrySync = async (bot: KeywordBot) => {
    setBusy(bot.id);
    const res = await api.retrySync(bot.id).catch(() => null);
    setBusy(null);
    if (!res?.ok) return void toast(t.actionError);
    replaceBot(res.bot);
    if (res.bot.syncError) toast(syncErrorText(t, res.bot.syncError, t.syncError));
  };

  const onToggle = async (bot: KeywordBot, active: boolean) => {
    setBusy(bot.id);
    // Копия без автоматизаций: включение - это сохранение, чтобы бот появился в Zernio.
    if (!bot.synced && active) {
      const res = await api.save(bot.id, { ...toDraft(bot), isActive: true }).catch(() => null);
      setBusy(null);
      if (!res?.ok) return void toast(t.actionError);
      replaceBot(res.bot);
      return;
    }
    const res = await api.setActive(bot.id, active).catch(() => null);
    setBusy(null);
    if (!res?.ok) return void toast(t.actionError);
    replaceBot({ ...bot, isActive: active });
  };

  const onDelete = async (bot: KeywordBot) => {
    setBusy(bot.id);
    const res = await api.remove(bot.id).catch(() => null);
    setBusy(null);
    if (!res?.ok) return void toast(t.actionError);
    setData((prev) =>
      prev.state === "ready" ? { ...prev, bots: prev.bots.filter((b) => b.id !== bot.id) } : prev,
    );
  };

  const header = (title: string, back?: (() => void) | undefined) => (
    <div className="flex min-w-0 items-center gap-2">
      {back ? (
        <button
          type="button"
          onClick={back}
          aria-label={t.back}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-muted"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </button>
      ) : null}
      <h1 className="min-w-0 truncate text-[32px] leading-tight">{title}</h1>
    </div>
  );

  // Пока нет ни одного подключённого аккаунта Instagram или Facebook, конструктор не показываем.
  const noAccounts = Boolean(ready && ready.accounts.length === 0);

  if (view.kind === "wizard" && ready && !noAccounts) {
    return (
      <div className="min-w-0 max-w-[980px]">
        {header(t.cardTitle, () => setView({ kind: "list" }))}
        <div className="mt-4">
          <KeywordBotWizard
            key={view.botId ?? "new"}
            initial={view.draft}
            initialStep={view.step}
            editing={Boolean(view.botId)}
            accounts={ready.accounts}
            workshopWords={ready.workshopWords}
            api={api}
            onCancel={() => setView({ kind: "list" })}
            onConnectInstagram={onConnectInstagram}
            onConnectFacebook={onConnectFacebook}
            onSubmit={async (draft) => {
              const res = await api.save(view.botId, draft);
              if (!res.ok) return res.error;
              replaceBot(res.bot);
              setView(view.botId ? { kind: "list" } : { kind: "done", bot: res.bot });
              if (view.botId && res.bot.syncError)
                toast(syncErrorText(t, res.bot.syncError, t.syncError));
              return null;
            }}
          />
        </div>
      </div>
    );
  }

  if (view.kind === "done") {
    return (
      <div className="min-w-0 max-w-[640px]">
        {header(t.cardTitle, () => setView({ kind: "list" }))}
        <div className="mt-4">
          <KeywordBotDone bot={view.bot} onList={() => setView({ kind: "list" })} />
        </div>
      </div>
    );
  }

  if (view.kind === "stats") {
    return (
      <div className="min-w-0 max-w-[640px]">
        {header(view.tab === "analytics" ? t.statsTitle : t.contactsTitle, () =>
          setView({ kind: "list" }),
        )}
        <div className="mt-4">
          <KeywordBotStats
            bot={view.bot}
            tab={view.tab}
            onTab={(tab) => setView({ ...view, tab })}
            api={api}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="min-w-0 max-w-[720px]" data-testid="keyword-bots-screen">
      {header(t.cardTitle, onBack)}
      <div
        role="tablist"
        aria-label={lang === "en" ? "Comment automation mode" : "Режим работы с комментариями"}
        className="mt-4 inline-flex max-w-full flex-wrap gap-1.5 rounded-full border border-border bg-card p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={sectionTab === "keywords"}
          data-testid="tab-keyword-bots"
          onClick={() => setSectionTab("keywords")}
          className={
            "min-h-9 rounded-full px-4 text-xs font-medium transition-colors " +
            (sectionTab === "keywords"
              ? "bg-foreground text-background"
              : "text-muted-foreground hover:text-foreground")
          }
        >
          {t.cardTitle}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={sectionTab === "autoreplies"}
          data-testid="tab-comment-autoreplies"
          onClick={() => setSectionTab("autoreplies")}
          className={
            "min-h-9 rounded-full px-4 text-xs font-medium transition-colors " +
            (sectionTab === "autoreplies"
              ? "bg-foreground text-background"
              : "text-muted-foreground hover:text-foreground")
          }
        >
          {lang === "en" ? "Comment auto-replies" : "Автоответы на комментарии"}
        </button>
      </div>
      {sectionTab === "autoreplies" ? (
        <CommentAutorepliesSection onConnectInstagram={onConnectInstagram} />
      ) : (
      <>
      <p className="mt-3 break-words text-sm text-muted-foreground">{t.screenLead}</p>
      {data.state === "loading" && (
        <div className="mt-6 flex items-center gap-2 text-sm text-muted-foreground">
          <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
          {t.loading}
        </div>
      )}
      {data.state === "error" && (
        <div className="mt-6 rounded-2xl border border-border bg-card p-4">
          <p className="text-sm">{data.notReady ? t.notReady : t.loadError}</p>
          <Button
            type="button"
            variant="outline"
            className="mt-3 min-h-11"
            onClick={() => void load()}
          >
            {t.retry}
          </Button>
        </div>
      )}
      {ready && noAccounts && (
        <div className="mt-5 min-w-0" data-testid="keyword-bots-connect-step">
          <KeywordConnectCard
            onConnectInstagram={onConnectInstagram}
            onConnectFacebook={onConnectFacebook}
          />
        </div>
      )}
      {ready && !noAccounts && (
        <>
          <Button
            type="button"
            size="lg"
            className="mt-5 min-h-12 w-full sm:w-auto"
            onClick={startNew}
            data-testid="keyword-bot-create"
          >
            <Plus aria-hidden="true" />
            {t.create}
          </Button>
          {ready.bots.length === 0 ? (
            <p className="mt-5 rounded-2xl border border-dashed border-border p-4 text-sm text-muted-foreground">
              {t.empty}
            </p>
          ) : (
            <div className="mt-5 grid min-w-0 gap-3">
              {ready.bots.map((bot) => (
                <KeywordBotItem
                  key={bot.id}
                  bot={bot}
                  busy={busy === bot.id}
                  onToggle={(active) => void onToggle(bot, active)}
                  onAction={(a) => void onAction(bot, a)}
                  onDelete={() => void onDelete(bot)}
                  onRetrySync={() => void onRetrySync(bot)}
                />
              ))}
            </div>
          )}
        </>
      )}
      </>
      )}
    </div>
  );
}
