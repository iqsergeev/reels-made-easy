import { CreditTopupButton } from "@/components/cabinet/CreditTopupDialog";
import { useCallback, useEffect, useState } from "react";
import { ExternalLink, LoaderCircle, MessageSquareText, Pause, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useLang } from "@/lib/i18n";
import {
  COMMENT_AUTOREPLY_CREDITS,
  COMMENT_AUTOREPLY_DAILY_LIMIT_MAX,
  COMMENT_AUTOREPLY_DAILY_LIMIT_MIN,
  clampDailyLimit,
  normalizeIgnoreWords,
  type CommentAutoreplyLogItem,
  type CommentAutoreplySetting,
  type CommentAutoreplyTone,
  type CommentSkipReason,
} from "@/lib/comment-autoreplies";
import {
  listCommentAutoreplies,
  previewCommentAutoreply,
  saveCommentAutoreplySetting,
  type ListCommentAutorepliesResult,
  type PreviewCommentAutoreplyResult,
  type SaveCommentAutoreplyResult,
} from "@/lib/comment-autoreplies.functions";

export type CommentAutorepliesApi = {
  list: () => Promise<ListCommentAutorepliesResult>;
  save: (input: {
    accountId: string;
    accountUsername: string;
    enabled: boolean;
    tone: CommentAutoreplyTone;
    askQuestion: boolean;
    ignoreWords: string[];
    dailyLimit: number;
  }) => Promise<SaveCommentAutoreplyResult>;
  preview: (input: {
    accountUsername: string;
    tone: CommentAutoreplyTone;
    askQuestion: boolean;
    postCaption?: string;
    commentText: string;
  }) => Promise<PreviewCommentAutoreplyResult>;
};

const defaultApi: CommentAutorepliesApi = {
  list: () => listCommentAutoreplies(),
  save: (data) => saveCommentAutoreplySetting({ data }),
  preview: (data) => previewCommentAutoreply({ data }),
};

const COPY = {
  ru: {
    lead: "OKI сам отвечает на комментарии под твоими роликами и постами в Instagram в твоём стиле - коротко, живо и без выдуманных фактов.",
    loading: "Загружаю настройки автоответов…",
    loadError: "Не получилось загрузить автоответы. Попробуй ещё раз.",
    notReady: "Раздел ещё обновляется, загляни через пару минут.",
    retry: "Повторить",
    noIgAccounts: "Подключи Instagram-аккаунт в разделе «Модули», чтобы включить умные автоответы на комментарии.",
    connectIg: "Подключить Instagram",
    toggleLabel: "Автоответы на комментарии",
    statusOn: "Включены",
    statusOff: "Выключены",
    statusPausedCredits: "На паузе - нет кредитов",
    noCreditsBanner: "Автоответы поставлены на паузу: на балансе закончились кредиты. Пополни баланс и включи снова.",
    toneLabel: "Стиль ответа",
    tones: {
      auto: "Как я пишу",
      friendly: "Дружелюбный",
      expert: "Экспертный",
      humorous: "С юмором",
    } as Record<CommentAutoreplyTone, string>,
    askQuestionLabel: "Задавать лёгкий вопрос в конце, чтобы продолжить диалог",
    ignoreWordsLabel: "Не отвечать, если в комментарии есть слова",
    ignoreWordsPlaceholder: "Например: реклама, сотрудничество, спам",
    dailyLimitLabel: "Лимит ответов в день",
    todayCounter: (sent: number, limit: number) => "Сегодня: " + sent + " из " + limit,
    creditNote: (c: number) =>
      c + " кредит за каждый отправленный ответ. Боты на кодовые слова всегда срабатывают первыми.",
    save: "Сохранить",
    saving: "Сохраняю…",
    saved: "Настройки автоответов сохранены",
    saveError: "Не получилось сохранить настройки",
    pauseBtn: "Поставить на паузу",
    previewToggle: "Проверить, как ответит OKI",
    previewCommentPlaceholder: "Вставь пример комментария зрителя…",
    previewCaptionPlaceholder: "О чём ролик (необязательно)",
    previewRun: "Показать пример ответа",
    previewHint: "Это только проверка - в Instagram ничего не отправится и кредиты не спишутся.",
    previewError: "Не получилось собрать пример ответа",
    logTitle: "Журнал ответов",
    logEmpty: "Ответов пока нет. Как только под новыми роликами появятся комментарии, они отобразятся здесь.",
    logCommentLabel: "Комментарий",
    logReplyLabel: "Ответ OKI",
    openReel: "Открыть ролик",
    statuses: {
      sent: "Отправлен",
      pending: "В очереди",
      skipped: "Пропущен",
      failed: "Ошибка",
    },
    skipReasons: {
      keyword_bot: "Обработал бот на кодовое слово",
      spam_or_abuse: "Спам, ссылка или грубость",
      ignore_word: "Слово из списка исключений",
      daily_limit: "Достигнут дневной лимит",
      no_credits: "Закончились кредиты",
      disabled: "Автоответы выключены",
      own_comment: "Свой комментарий",
      older_than_enabled: "Комментарий до включения",
      duplicate: "Уже обработан",
      empty_comment: "Пустой комментарий",
      error: "Не удалось отправить",
    } as Record<CommentSkipReason, string>,
  },
  en: {
    lead: "OKI replies to comments under your own Instagram reels and posts in your voice - short, natural and grounded in your profile.",
    loading: "Loading auto-reply settings…",
    loadError: "Could not load auto-replies. Try again.",
    notReady: "This section is still updating, check back in a couple of minutes.",
    retry: "Retry",
    noIgAccounts: "Connect an Instagram account in Modules to turn on smart comment auto-replies.",
    connectIg: "Connect Instagram",
    toggleLabel: "Comment auto-replies",
    statusOn: "On",
    statusOff: "Off",
    statusPausedCredits: "Paused - out of credits",
    noCreditsBanner: "Auto-replies are paused because your credit balance ran out. Top up and turn them back on.",
    toneLabel: "Reply tone",
    tones: {
      auto: "My style",
      friendly: "Friendly",
      expert: "Expert",
      humorous: "Playful",
    } as Record<CommentAutoreplyTone, string>,
    askQuestionLabel: "End with a light question to keep the conversation going",
    ignoreWordsLabel: "Do not reply if comment contains words",
    ignoreWordsPlaceholder: "e.g. promo, collab, spam",
    dailyLimitLabel: "Daily reply limit",
    todayCounter: (sent: number, limit: number) => "Today: " + sent + " of " + limit,
    creditNote: (c: number) =>
      c + " credit per sent reply. Code-word automations always take priority.",
    save: "Save",
    saving: "Saving…",
    saved: "Auto-reply settings saved",
    saveError: "Could not save settings",
    pauseBtn: "Pause",
    previewToggle: "Test how OKI replies",
    previewCommentPlaceholder: "Paste a sample viewer comment…",
    previewCaptionPlaceholder: "What the reel is about (optional)",
    previewRun: "Preview reply",
    previewHint: "Preview only - nothing is posted to Instagram and no credits are charged.",
    previewError: "Could not generate preview",
    logTitle: "Reply log",
    logEmpty: "No replies yet. Once comments arrive after you turn this on, they will appear here.",
    logCommentLabel: "Comment",
    logReplyLabel: "OKI reply",
    openReel: "Open reel",
    statuses: {
      sent: "Sent",
      pending: "Queued",
      skipped: "Skipped",
      failed: "Failed",
    },
    skipReasons: {
      keyword_bot: "Handled by code-word bot",
      spam_or_abuse: "Spam, link or abuse",
      ignore_word: "Matched ignore list",
      daily_limit: "Daily limit reached",
      no_credits: "Out of credits",
      disabled: "Auto-replies off",
      own_comment: "Own comment",
      older_than_enabled: "Older than enable time",
      duplicate: "Duplicate",
      empty_comment: "Empty comment",
      error: "Send failed",
    } as Record<CommentSkipReason, string>,
  },
};

function formatTime(iso: string | null, lang: "ru" | "en"): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat(lang === "en" ? "en-US" : "ru-RU", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

type DraftState = {
  enabled: boolean;
  tone: CommentAutoreplyTone;
  askQuestion: boolean;
  ignoreWordsRaw: string;
  dailyLimit: number;
};

function settingToDraft(s: CommentAutoreplySetting): DraftState {
  return {
    enabled: s.enabled,
    tone: s.tone,
    askQuestion: s.askQuestion,
    ignoreWordsRaw: s.ignoreWords.join(", "),
    dailyLimit: s.dailyLimit,
  };
}

export function CommentAutorepliesSection({
  onConnectInstagram,
  api = defaultApi,
}: {
  onConnectInstagram?: (() => void) | undefined;
  api?: CommentAutorepliesApi;
}) {
  const { lang } = useLang();
  const locale = lang === "en" ? "en" : "ru";
  const t = COPY[locale];

  const [state, setState] = useState<
    | { kind: "loading" }
    | { kind: "error"; notReady: boolean }
    | {
        kind: "ready";
        settings: CommentAutoreplySetting[];
        logs: CommentAutoreplyLogItem[];
        repliedToday: Record<string, number>;
        creditsPerReply: number;
      }
  >({ kind: "loading" });

  const [drafts, setDrafts] = useState<Record<string, DraftState>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [previewOpenId, setPreviewOpenId] = useState<string | null>(null);
  const [previewComment, setPreviewComment] = useState("");
  const [previewCaption, setPreviewCaption] = useState("");
  const [previewResult, setPreviewResult] = useState<string | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    const res = await api.list().catch(() => null);
    if (!res || !res.ok) {
      setState({ kind: "error", notReady: res?.ok === false && res.error === "not_ready" });
      return;
    }
    const nextDrafts: Record<string, DraftState> = {};
    for (const s of res.settings) nextDrafts[s.accountId] = settingToDraft(s);
    setDrafts(nextDrafts);
    setState({
      kind: "ready",
      settings: res.settings,
      logs: res.logs,
      repliedToday: res.repliedTodayByAccount,
      creditsPerReply: res.creditsPerReply || COMMENT_AUTOREPLY_CREDITS,
    });
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  const patchDraft = (accountId: string, patch: Partial<DraftState>) => {
    setDrafts((prev) => {
      const cur = prev[accountId];
      if (!cur) return prev;
      return { ...prev, [accountId]: { ...cur, ...patch } };
    });
  };

  const persist = async (setting: CommentAutoreplySetting, override?: Partial<DraftState>) => {
    const cur = drafts[setting.accountId] ?? settingToDraft(setting);
    const merged: DraftState = { ...cur, ...override };
    setSavingId(setting.accountId);
    const res = await api
      .save({
        accountId: setting.accountId,
        accountUsername: setting.accountUsername,
        enabled: merged.enabled,
        tone: merged.tone,
        askQuestion: merged.askQuestion,
        ignoreWords: normalizeIgnoreWords(merged.ignoreWordsRaw),
        dailyLimit: clampDailyLimit(merged.dailyLimit),
      })
      .catch(() => null);
    setSavingId(null);
    if (!res || !res.ok) {
      toast(t.saveError);
      return;
    }
    setDrafts((prev) => ({ ...prev, [setting.accountId]: settingToDraft(res.setting) }));
    setState((prev) =>
      prev.kind !== "ready"
        ? prev
        : {
            ...prev,
            settings: prev.settings.map((s) =>
              s.accountId === res.setting.accountId ? res.setting : s,
            ),
          },
    );
    toast(t.saved);
  };

  const runPreview = async (setting: CommentAutoreplySetting) => {
    const text = previewComment.trim();
    if (!text) return;
    const d = drafts[setting.accountId] ?? settingToDraft(setting);
    setPreviewBusy(true);
    setPreviewResult(null);
    const res = await api
      .preview({
        accountUsername: setting.accountUsername,
        tone: d.tone,
        askQuestion: d.askQuestion,
        postCaption: previewCaption.trim() || undefined,
        commentText: text,
      })
      .catch(() => null);
    setPreviewBusy(false);
    if (!res || !res.ok) {
      toast(t.previewError);
      return;
    }
    setPreviewResult(res.reply);
  };

  if (state.kind === "loading") {
    return (
      <div className="mt-5 flex items-center gap-2 text-sm text-muted-foreground">
        <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
        {t.loading}
      </div>
    );
  }

  if (state.kind === "error") {
    return (
      <div className="mt-5 rounded-2xl border border-border bg-card p-4">
        <p className="text-sm">{state.notReady ? t.notReady : t.loadError}</p>
        <Button type="button" variant="outline" className="mt-3 min-h-11" onClick={() => void load()}>
          {t.retry}
        </Button>
      </div>
    );
  }

  if (state.settings.length === 0) {
    return (
      <div className="mt-5 rounded-2xl border border-border bg-card p-5" data-testid="autoreplies-no-accounts">
        <p className="break-words text-sm text-muted-foreground">{t.noIgAccounts}</p>
        {onConnectInstagram ? (
          <Button type="button" className="mt-4 min-h-11" onClick={onConnectInstagram}>
            {t.connectIg}
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="mt-5 grid min-w-0 gap-4" data-testid="comment-autoreplies-section">
      <p className="break-words text-sm text-muted-foreground">{t.lead}</p>

      {state.settings.map((setting) => {
        const d = drafts[setting.accountId] ?? settingToDraft(setting);
        const busy = savingId === setting.accountId;
        const sentToday = state.repliedToday[setting.accountId] ?? 0;
        const pausedByCredits = !setting.enabled && setting.pausedReason === "no_credits";
        const previewOpen = previewOpenId === setting.accountId;

        return (
          <div
            key={setting.accountId}
            className="min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5"
            data-testid={"autoreply-account-" + setting.accountId}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-base font-medium">
                    @{setting.accountUsername || setting.accountId}
                  </span>
                  <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs text-secondary-foreground">
                    {setting.enabled
                      ? t.statusOn
                      : pausedByCredits
                        ? t.statusPausedCredits
                        : t.statusOff}
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {t.todayCounter(sentToday, d.dailyLimit)}
                </p>
              </div>

              <div className="flex items-center gap-2.5">
                <span className="text-sm text-muted-foreground">{t.toggleLabel}</span>
                <Switch
                  checked={d.enabled}
                  disabled={busy}
                  aria-label={t.toggleLabel}
                  onCheckedChange={(checked) => {
                    patchDraft(setting.accountId, { enabled: checked });
                    void persist(setting, { enabled: checked });
                  }}
                />
              </div>
            </div>

            {pausedByCredits && (
              <div
                className="mt-3 rounded-xl border border-border bg-muted/60 p-3 text-xs text-foreground"
                data-testid="autoreply-no-credits-note"
              >
                {t.noCreditsBanner}
                <div className="mt-2"><CreditTopupButton /></div>
              </div>
            )}

            <div className="mt-4 grid min-w-0 gap-4 border-t border-border pt-4">
              {/* Стиль ответа */}
              <div className="min-w-0">
                <label className="block text-xs font-medium text-muted-foreground">
                  {t.toneLabel}
                </label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {(["auto", "friendly", "expert", "humorous"] as const).map((toneKey) => {
                    const active = d.tone === toneKey;
                    return (
                      <button
                        key={toneKey}
                        type="button"
                        onClick={() => patchDraft(setting.accountId, { tone: toneKey })}
                        className={
                          "min-h-9 rounded-full border px-3.5 text-xs transition-colors " +
                          (active
                            ? "border-foreground bg-foreground text-background"
                            : "border-border bg-secondary text-secondary-foreground hover:bg-muted")
                        }
                      >
                        {t.tones[toneKey]}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Вопрос в конце */}
              <label className="flex min-w-0 cursor-pointer items-center justify-between gap-3">
                <span className="break-words text-sm">{t.askQuestionLabel}</span>
                <Switch
                  checked={d.askQuestion}
                  onCheckedChange={(checked) =>
                    patchDraft(setting.accountId, { askQuestion: checked })
                  }
                />
              </label>

              {/* Слова-исключения */}
              <div className="min-w-0">
                <label className="block text-xs font-medium text-muted-foreground">
                  {t.ignoreWordsLabel}
                </label>
                <input
                  type="text"
                  value={d.ignoreWordsRaw}
                  onChange={(e) =>
                    patchDraft(setting.accountId, { ignoreWordsRaw: e.target.value })
                  }
                  placeholder={t.ignoreWordsPlaceholder}
                  className="mt-1.5 w-full min-w-0 rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-foreground"
                />
              </div>

              {/* Дневной лимит */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="text-xs font-medium text-muted-foreground">
                  {t.dailyLimitLabel} ({COMMENT_AUTOREPLY_DAILY_LIMIT_MIN}-
                  {COMMENT_AUTOREPLY_DAILY_LIMIT_MAX})
                </label>
                <input
                  type="number"
                  min={COMMENT_AUTOREPLY_DAILY_LIMIT_MIN}
                  max={COMMENT_AUTOREPLY_DAILY_LIMIT_MAX}
                  value={d.dailyLimit}
                  onChange={(e) =>
                    patchDraft(setting.accountId, {
                      dailyLimit: clampDailyLimit(Number(e.target.value)),
                    })
                  }
                  className="w-24 rounded-xl border border-border bg-background px-3 py-2 text-right text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-foreground"
                />
              </div>

              <p className="break-words text-xs text-muted-foreground">
                {t.creditNote(state.creditsPerReply)}
              </p>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  className="min-h-10"
                  disabled={busy}
                  onClick={() => void persist(setting)}
                >
                  {busy ? t.saving : t.save}
                </Button>
                {setting.enabled && (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-10"
                    disabled={busy}
                    onClick={() => {
                      patchDraft(setting.accountId, { enabled: false });
                      void persist(setting, { enabled: false });
                    }}
                  >
                    <Pause className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                    {t.pauseBtn}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-10 text-xs text-muted-foreground"
                  onClick={() => {
                    setPreviewOpenId(previewOpen ? null : setting.accountId);
                    setPreviewResult(null);
                  }}
                >
                  <Sparkles className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  {t.previewToggle}
                </Button>
              </div>

              {previewOpen && (
                <div className="grid min-w-0 gap-2.5 rounded-xl border border-border bg-muted/40 p-3">
                  <input
                    type="text"
                    value={previewCaption}
                    onChange={(e) => setPreviewCaption(e.target.value)}
                    placeholder={t.previewCaptionPlaceholder}
                    className="w-full min-w-0 rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
                  />
                  <input
                    type="text"
                    value={previewComment}
                    onChange={(e) => setPreviewComment(e.target.value)}
                    placeholder={t.previewCommentPlaceholder}
                    className="w-full min-w-0 rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={previewBusy || !previewComment.trim()}
                      onClick={() => void runPreview(setting)}
                    >
                      {previewBusy ? (
                        <LoaderCircle className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                      ) : null}
                      {t.previewRun}
                    </Button>
                    <span className="text-[11px] text-muted-foreground">{t.previewHint}</span>
                  </div>
                  {previewResult && (
                    <div className="rounded-lg border border-border bg-card p-3 text-sm">
                      <div className="text-[11px] text-muted-foreground">{t.logReplyLabel}</div>
                      <p className="mt-1 break-words">{previewResult}</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })}

      {/* Журнал ответов */}
      <div className="min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5">
        <div className="flex items-center gap-2">
          <MessageSquareText className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <h2 className="text-base font-medium">{t.logTitle}</h2>
        </div>

        {state.logs.length === 0 ? (
          <p className="mt-3 break-words text-sm text-muted-foreground">{t.logEmpty}</p>
        ) : (
          <div className="mt-3 grid min-w-0 gap-2.5" data-testid="autoreply-logs-list">
            {state.logs.map((item) => (
              <div
                key={item.id}
                className="min-w-0 rounded-xl border border-border bg-background p-3 text-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className="truncate font-medium text-foreground">
                    {item.commenterUsername ? "@" + item.commenterUsername : t.logCommentLabel}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] text-secondary-foreground">
                      {t.statuses[item.status]}
                    </span>
                    <span>{formatTime(item.repliedAt ?? item.createdAt, locale)}</span>
                  </div>
                </div>

                <p className="mt-1.5 break-words text-sm text-muted-foreground">
                  {item.commentText}
                </p>

                {item.replyText ? (
                  <div className="mt-2 rounded-lg border border-border bg-card p-2.5">
                    <div className="text-[11px] text-muted-foreground">{t.logReplyLabel}</div>
                    <p className="mt-0.5 break-words text-sm text-foreground">{item.replyText}</p>
                  </div>
                ) : item.skipReason ? (
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    {t.skipReasons[item.skipReason] ?? item.skipReason}
                  </p>
                ) : null}

                {(item.postUrl || item.postCaption) && (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    {item.postCaption ? (
                      <span className="min-w-0 truncate">{item.postCaption.slice(0, 90)}</span>
                    ) : (
                      <span />
                    )}
                    {item.postUrl ? (
                      <a
                        href={item.postUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex shrink-0 items-center gap-1 underline hover:text-foreground"
                      >
                        {t.openReel}
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    ) : null}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
