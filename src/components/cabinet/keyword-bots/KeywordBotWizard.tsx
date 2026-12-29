import { useEffect, useState } from "react";
import { Check, Eye, EyeOff, Facebook, Instagram, LoaderCircle, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/lib/cabinet-i18n";
import { useLang } from "@/lib/i18n";
import {
  COMMENT_REPLIES_MAX,
  DM_TEXT_MAX,
  EXTRA_DELAY_OPTIONS,
  LINK_TITLE_MAX,
  POSTS_MAX,
  effectiveKeywords,
  errorStep,
  keywordBotMatches,
  withLiveAccountName,
  validateKeywordBotDraft,
  type KeywordBotDraft,
  type KeywordBotDraftError,
} from "@/lib/keyword-bots";
import type { KeywordBotAccount } from "@/lib/keyword-bots.functions";
import type { KeywordBotPost } from "@/lib/keyword-bots.server";
import { KeywordConnectCard } from "./KeywordConnectCard";
import { KeywordTagInput } from "./KeywordTagInput";
import { PhonePreview } from "./PhonePreview";
import type { KeywordBotsApi } from "./api";

export type WizardStep = 1 | 2 | 3;
export type WizardSubmitError =
  KeywordBotDraftError | "account_not_connected" | "not_found" | "save" | "not_ready";

function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: Array<{ id: T; label: string; disabled?: boolean }>;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="grid min-w-0 grid-cols-2 gap-1 rounded-xl bg-muted p-1"
    >
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          disabled={o.disabled}
          onClick={() => onChange(o.id)}
          className={
            "min-h-10 min-w-0 truncate rounded-lg px-2 text-sm font-medium transition-colors disabled:opacity-40 " +
            (value === o.id ? "bg-background text-foreground shadow-sm" : "text-muted-foreground")
          }
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Field({
  label,
  hint,
  children,
  htmlFor,
}: {
  label: string;
  hint?: string | undefined;
  children: React.ReactNode;
  htmlFor?: string;
}) {
  return (
    <div className="min-w-0">
      <label className="mb-1.5 block text-sm font-semibold" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {hint && <p className="mt-1.5 break-words text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function ToggleRow({
  label,
  hint,
  checked,
  onChange,
  disabled,
  testId,
}: {
  label: string;
  hint?: string | undefined;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  testId?: string;
}) {
  return (
    <div className="flex min-w-0 items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="text-sm font-semibold">{label}</div>
        {hint && <p className="mt-0.5 break-words text-xs text-muted-foreground">{hint}</p>}
      </div>
      <Switch
        checked={checked}
        onCheckedChange={onChange}
        disabled={disabled}
        aria-label={label}
        data-testid={testId}
      />
    </div>
  );
}

export function KeywordBotWizard({
  initial,
  initialStep = 1,
  editing,
  accounts,
  workshopWords,
  api,
  onCancel,
  onSubmit,
  onConnectInstagram,
  onConnectFacebook,
}: {
  initial: KeywordBotDraft;
  initialStep?: WizardStep;
  editing: boolean;
  accounts: KeywordBotAccount[];
  workshopWords: string[];
  api: Pick<KeywordBotsApi, "posts">;
  onCancel: () => void;
  onSubmit: (draft: KeywordBotDraft) => Promise<WizardSubmitError | null>;
  onConnectInstagram?: (() => void) | undefined;
  onConnectFacebook?: (() => void) | undefined;
}) {
  const t = useT().keywordBots;
  const [d, setD] = useState<KeywordBotDraft>(() => withLiveAccountName(initial, accounts));
  const [step, setStep] = useState<WizardStep>(initialStep);
  const [error, setError] = useState<WizardSubmitError | null>(null);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(false);
  const [posts, setPosts] = useState<{
    state: "idle" | "loading" | "error" | "ready";
    list: KeywordBotPost[];
  }>({ state: "idle", list: [] });
  const patch = (p: Partial<KeywordBotDraft>) => {
    setError(null);
    setD((prev) => ({ ...prev, ...p }));
  };

  useEffect(() => {
    if (d.postsScope !== "selected" || !d.accountId) return;
    let alive = true;
    setPosts({ state: "loading", list: [] });
    void api.posts(d.accountId).then(
      (res) =>
        alive &&
        setPosts(res.ok ? { state: "ready", list: res.posts } : { state: "error", list: [] }),
      () => alive && setPosts({ state: "error", list: [] }),
    );
    return () => {
      alive = false;
    };
  }, [d.postsScope, d.accountId, api]);

  const stepTitles = [t.step1, t.step2, t.step3];
  const go = async (dir: -1 | 1) => {
    if (dir === -1) {
      if (step === 1) onCancel();
      else setStep((step - 1) as WizardStep);
      return;
    }
    const invalid = validateKeywordBotDraft(d);
    if (invalid && errorStep(invalid) <= step) {
      setError(invalid);
      return;
    }
    if (step < 3) {
      setStep((step + 1) as WizardStep);
      setError(null);
      return;
    }
    setSaving(true);
    const res = await onSubmit(d).catch(() => "save" as const);
    setSaving(false);
    if (res) {
      setError(res);
      if (
        res in
        {
          account: 1,
          keywords: 1,
          dm_any: 1,
          posts: 1,
          follow_platform: 1,
          dm_text: 1,
          link_url: 1,
          link_title: 1,
        }
      ) {
        setStep(errorStep(res as KeywordBotDraftError));
      }
    }
  };

  const noAccounts = accounts.length === 0;

  return (
    <div className="min-w-0" data-testid="keyword-bot-wizard">
      <div className="text-sm text-muted-foreground">{t.stepOf(step)}</div>
      <h2 className="mt-1 break-words text-2xl font-semibold">
        {editing ? t.wizardEdit : t.wizardNew}
      </h2>
      <div className="mt-3 grid grid-cols-3 gap-1.5" aria-hidden="true">
        {[1, 2, 3].map((n) => (
          <span
            key={n}
            className={"h-1.5 rounded-full " + (n <= step ? "bg-foreground" : "bg-muted")}
          />
        ))}
      </div>
      <div className="mt-1.5 text-sm font-medium">{stepTitles[step - 1]}</div>

      <div className="mt-5 grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex min-w-0 flex-col gap-5">
          {step === 1 && (
            <>
              <Field label={t.account}>
                {noAccounts ? (
                  <KeywordConnectCard
                    onConnectInstagram={onConnectInstagram}
                    onConnectFacebook={onConnectFacebook}
                  />
                ) : (
                  <div role="radiogroup" aria-label={t.account} className="flex flex-col gap-2">
                    {accounts.map((a) => {
                      const on = d.accountId === a.id;
                      const Icon = a.platform === "facebook" ? Facebook : Instagram;
                      return (
                        <button
                          key={`${a.platform}:${a.id}`}
                          type="button"
                          role="radio"
                          aria-checked={on}
                          onClick={() =>
                            patch({
                              accountId: a.id,
                              platform: a.platform,
                              accountUsername: a.username,
                              postIds: [],
                              ...(a.platform === "facebook" ? { checkFollow: false } : {}),
                            })
                          }
                          className={
                            "flex min-h-12 min-w-0 items-center gap-3 rounded-xl border px-3 text-left transition-colors " +
                            (on ? "border-foreground bg-muted/60" : "border-border")
                          }
                        >
                          <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                          <span className="min-w-0 flex-1 truncate">
                            {a.platform === "instagram" ? `@${a.username}` : a.username}
                          </span>
                          {on && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </Field>

              {!noAccounts && (
                <>
              <Field label={t.name} htmlFor="kw-name">
                <Input
                  id="kw-name"
                  value={d.name}
                  maxLength={80}
                  placeholder={t.namePlaceholder}
                  className="text-base"
                  onChange={(e) => patch({ name: e.target.value })}
                />
              </Field>

              <ToggleRow
                label={t.checkFollow}
                hint={d.platform === "facebook" ? t.checkFollowFbOff : t.checkFollowHint}
                checked={d.checkFollow}
                disabled={d.platform === "facebook"}
                onChange={(v) => patch({ checkFollow: v })}
                testId="kw-check-follow"
              />

              <Field label={t.where} hint={d.trigger === "dm" ? t.whereDmHint : undefined}>
                <Segmented
                  label={t.where}
                  value={d.trigger}
                  onChange={(v) =>
                    patch({ trigger: v, ...(v === "dm" ? { matchAny: false } : {}) })
                  }
                  options={[
                    { id: "comment", label: t.whereComment },
                    { id: "dm", label: t.whereDm },
                  ]}
                />
              </Field>

              <Field label={t.which} hint={d.trigger === "dm" ? t.anyDmOff : undefined}>
                <Segmented
                  label={t.which}
                  value={d.matchAny ? "any" : "keyword"}
                  onChange={(v) => patch({ matchAny: v === "any" })}
                  options={[
                    { id: "keyword", label: t.whichKeyword },
                    { id: "any", label: t.whichAny, disabled: d.trigger === "dm" },
                  ]}
                />
              </Field>

              {!d.matchAny && (
                <>
                  <Field label={t.keywords} hint={t.keywordsHint} htmlFor="kw-words">
                    <KeywordTagInput
                      id="kw-words"
                      value={d.keywords}
                      onChange={(keywords) => patch({ keywords })}
                    />
                  </Field>
                  <ToggleRow
                    label={t.workshopWords}
                    hint={t.workshopWordsHint(workshopWords.slice(0, 6).join(", "))}
                    checked={d.useWorkshopWords}
                    onChange={(v) => patch({ useWorkshopWords: v })}
                  />
                  <ToggleRow
                    label={t.exact}
                    hint={d.exactMatch ? t.exactHint : t.wordHint}
                    checked={d.exactMatch}
                    onChange={(v) => patch({ exactMatch: v })}
                  />
                  <KeywordCheck draft={d} keywords={effectiveKeywords(d, workshopWords)} />
                </>
              )}

              <Field
                label={t.posts}
                hint={d.postsScope === "selected" ? t.postsLimit(POSTS_MAX) : undefined}
              >
                <Segmented
                  label={t.posts}
                  value={d.postsScope}
                  onChange={(v) => patch({ postsScope: v })}
                  options={[
                    { id: "all", label: t.postsAll },
                    { id: "selected", label: t.postsSelected },
                  ]}
                />
                {d.postsScope === "selected" && (
                  <div className="mt-3">
                    {posts.state === "loading" && (
                      <p className="text-sm text-muted-foreground">{t.postsLoading}</p>
                    )}
                    {posts.state === "error" && (
                      <p className="text-sm text-destructive">{t.postsError}</p>
                    )}
                    {posts.state === "ready" && posts.list.length === 0 && (
                      <p className="text-sm text-muted-foreground">{t.postsEmpty}</p>
                    )}
                    {posts.list.length > 0 && (
                      <div className="grid grid-cols-3 gap-2" data-testid="kw-posts">
                        {posts.list.map((p) => {
                          const on = d.postIds.includes(p.id);
                          return (
                            <button
                              key={p.id}
                              type="button"
                              aria-pressed={on}
                              aria-label={p.caption || t.postUntitled}
                              onClick={() =>
                                patch({
                                  postIds: on
                                    ? d.postIds.filter((x) => x !== p.id)
                                    : d.postIds.length < POSTS_MAX
                                      ? [...d.postIds, p.id]
                                      : d.postIds,
                                })
                              }
                              className={
                                "relative aspect-[9/16] min-w-0 overflow-hidden rounded-lg border-2 bg-muted " +
                                (on ? "border-foreground" : "border-transparent")
                              }
                            >
                              {p.thumbnailUrl ? (
                                <img
                                  src={p.thumbnailUrl}
                                  alt=""
                                  loading="lazy"
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <span className="block p-1 text-left text-[10px] text-muted-foreground">
                                  {p.caption || t.postUntitled}
                                </span>
                              )}
                              {on && (
                                <span className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-foreground text-background">
                                  <Check className="h-3 w-3" aria-hidden="true" />
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </Field>
                </>
              )}
            </>
          )}

          {step === 2 && (
            <>
              {d.checkFollow && d.platform === "instagram" && (
                <Field label={t.followText} htmlFor="kw-follow">
                  <Textarea
                    id="kw-follow"
                    value={d.followText}
                    maxLength={640}
                    rows={3}
                    className="text-base"
                    onChange={(e) => patch({ followText: e.target.value })}
                  />
                </Field>
              )}
              <Field
                label={t.dmText}
                hint={`${t.dmTextHint} · ${d.dmText.length}/${DM_TEXT_MAX}`}
                htmlFor="kw-dm"
              >
                <Textarea
                  id="kw-dm"
                  value={d.dmText}
                  maxLength={DM_TEXT_MAX}
                  rows={4}
                  className="text-base"
                  onChange={(e) => patch({ dmText: e.target.value })}
                />
              </Field>
              <Field label={t.linkUrl} htmlFor="kw-link">
                <Input
                  id="kw-link"
                  type="url"
                  inputMode="url"
                  autoCapitalize="none"
                  value={d.linkUrl}
                  placeholder="https://"
                  className="text-base"
                  onChange={(e) => patch({ linkUrl: e.target.value })}
                />
              </Field>
              <Field
                label={t.linkTitle}
                hint={`${d.linkTitle.length}/${LINK_TITLE_MAX}`}
                htmlFor="kw-link-title"
              >
                <Input
                  id="kw-link-title"
                  value={d.linkTitle}
                  maxLength={LINK_TITLE_MAX}
                  className="text-base"
                  onChange={(e) => patch({ linkTitle: e.target.value })}
                />
              </Field>
            </>
          )}

          {step === 3 && (
            <>
              {d.trigger === "comment" || d.trigger === "dm" ? (
                <Field label={t.replies} hint={t.repliesHint}>
                  <div className="flex flex-col gap-2" data-testid="kw-replies">
                    {d.commentReplies.map((r, i) => (
                      <div key={i} className="flex min-w-0 items-center gap-2">
                        <Input
                          value={r}
                          maxLength={300}
                          placeholder={t.replyPlaceholder}
                          aria-label={`${t.replies} ${i + 1}`}
                          className="min-w-0 flex-1 text-base"
                          onChange={(e) =>
                            patch({
                              commentReplies: d.commentReplies.map((x, j) =>
                                j === i ? e.target.value : x,
                              ),
                            })
                          }
                        />
                        <button
                          type="button"
                          aria-label={t.removeReply}
                          className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted"
                          onClick={() =>
                            patch({ commentReplies: d.commentReplies.filter((_, j) => j !== i) })
                          }
                        >
                          <X className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                    {d.commentReplies.length < COMMENT_REPLIES_MAX && (
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11 w-full sm:w-auto"
                        onClick={() => patch({ commentReplies: [...d.commentReplies, ""] })}
                      >
                        <Plus aria-hidden="true" />
                        {t.addReply}
                      </Button>
                    )}
                  </div>
                </Field>
              ) : null}

              <div className="flex flex-col gap-3 rounded-xl border border-border p-3">
                <ToggleRow
                  label={t.reminder}
                  hint={t.reminderHint}
                  checked={d.reminderEnabled}
                  onChange={(v) => patch({ reminderEnabled: v })}
                  testId="kw-reminder"
                />
                {d.reminderEnabled && (
                  <Textarea
                    value={d.reminderText}
                    maxLength={640}
                    rows={2}
                    aria-label={t.reminderText}
                    className="text-base"
                    onChange={(e) => patch({ reminderText: e.target.value })}
                  />
                )}
              </div>

              <div className="flex flex-col gap-3 rounded-xl border border-border p-3">
                <ToggleRow
                  label={t.extra}
                  checked={d.extraEnabled}
                  onChange={(v) => patch({ extraEnabled: v })}
                  testId="kw-extra"
                />
                {d.extraEnabled && (
                  <>
                    <Textarea
                      value={d.extraText}
                      maxLength={640}
                      rows={2}
                      aria-label={t.extraText}
                      className="text-base"
                      onChange={(e) => patch({ extraText: e.target.value })}
                    />
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="text-sm text-muted-foreground">{t.extraDelay}</span>
                      {EXTRA_DELAY_OPTIONS.map((m) => (
                        <button
                          key={m}
                          type="button"
                          aria-pressed={d.extraDelayMinutes === m}
                          onClick={() => patch({ extraDelayMinutes: m })}
                          className={
                            "min-h-9 rounded-full border px-3 text-sm " +
                            (d.extraDelayMinutes === m
                              ? "border-foreground bg-muted font-semibold"
                              : "border-border text-muted-foreground")
                          }
                        >
                          {t.delayLabel(m)}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </>
          )}

          {error && (
            <p className="break-words text-sm text-destructive" role="alert" data-testid="kw-error">
              {t.errors[error]}
            </p>
          )}

          <div className="lg:hidden">
            <Button
              type="button"
              variant="ghost"
              className="min-h-11 w-full"
              onClick={() => setPreview((v) => !v)}
              aria-expanded={preview}
            >
              {preview ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
              {preview ? t.previewClose : t.previewOpen}
            </Button>
            {preview && (
              <div className="mt-3">
                <PhonePreview draft={d} workshopWords={workshopWords} />
              </div>
            )}
          </div>

          <div className="flex gap-2 pb-2">
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="min-h-12 flex-1"
              onClick={() => void go(-1)}
              disabled={saving}
            >
              {t.prev}
            </Button>
            <Button
              type="button"
              size="lg"
              className="min-h-12 flex-1"
              onClick={() => void go(1)}
              disabled={saving || (step === 1 && noAccounts)}
              data-testid="kw-next"
            >
              {saving && <LoaderCircle className="animate-spin" aria-hidden="true" />}
              {saving ? t.saving : step < 3 ? t.next : editing ? t.save : t.createBtn}
            </Button>
          </div>
        </div>

        <aside className="hidden lg:block">
          <div className="sticky top-4">
            <div className="mb-2 text-center text-xs text-muted-foreground">{t.previewTitle}</div>
            <PhonePreview draft={d} workshopWords={workshopWords} />
          </div>
        </aside>
      </div>
    </div>
  );
}

/** Проверка кодового слова без отправки сообщений. */
function KeywordCheck({ draft, keywords }: { draft: KeywordBotDraft; keywords: string[] }) {
  const { lang } = useLang();
  const en = lang === "en";
  const [text, setText] = useState("");
  const [source, setSource] = useState<"comment" | "dm">("comment");
  const hit = text.trim() ? keywordBotMatches(draft, keywords, text, source) : null;
  return (
    <div className="min-w-0 rounded-xl border border-border p-3" data-testid="kw-check">
      <label htmlFor="kw-check-text" className="block text-sm font-semibold">
        {en ? "Test a keyword" : "Проверить кодовое слово"}
      </label>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {en ? "A check only, nothing is sent." : "Только проверка, сообщения никому не уходят."}
      </p>
      <div className="mt-2 flex flex-col gap-2">
        <Segmented
          label={en ? "Where it is written" : "Где написано"}
          value={source}
          onChange={setSource}
          options={[
            { id: "comment", label: en ? "Comment" : "Комментарий" },
            { id: "dm", label: en ? "Direct" : "Директ" },
          ]}
        />
        <Input
          id="kw-check-text"
          value={text}
          maxLength={200}
          placeholder={keywords[0] ?? ""}
          className="text-base"
          onChange={(e) => setText(e.target.value)}
        />
      </div>
      {hit !== null && (
        <p className="mt-2 text-sm" role="status" data-testid="kw-check-result">
          {hit
            ? en
              ? "The automation will respond"
              : "Автоматизация сработает"
            : source === "dm" && draft.trigger !== "dm"
              ? en
                ? "This automation only responds to comments"
                : "Эта автоматизация отвечает только на комментарии"
              : en
                ? "The automation will not respond"
                : "Автоматизация не сработает"}
        </p>
      )}
    </div>
  );
}
