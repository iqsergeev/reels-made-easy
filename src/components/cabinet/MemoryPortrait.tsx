import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Check, Download, LoaderCircle, RotateCcw, User } from "lucide-react";
import { cn } from "@/lib/utils";
import { getMemoryPortrait, pullBaseExpertiseToAccount, saveMemoryPortrait } from "@/lib/author-unpack.functions";
import { MEMORY_LAYER_MAX, portraitCounter, type MemoryLayers } from "@/lib/memory-portrait";
import {
  accountHandle,
  readChatAccountChoice,
  resolveChatAccount,
  subscribeChatAccountChoice,
  type ChatAccount,
} from "@/lib/chat-account";
import { PlatformIcon } from "./AccountHandle";

const RU = {
  title: "Моя память",
  facts: "Факты о тебе",
  voice: "Голос и тон",
  stories: "Истории удачных роликов",
  save: "Сохранить",
  saving: "Сохраняю…",
  saved: "Сохранено",
  rebuild: "Собрать заново из профиля",
  pullBase: "Подтянуть базовую экспертность",
  pullingBase: "Подтягиваю…",
  pulledBase: "Базовая экспертность добавлена",
  generalProfile: "Общий профиль",
  inheritedHint: "Базовая экспертность подхвачена автоматически - правки здесь сохраняются только для этого аккаунта.",
  isolatedHint: "Память этого аккаунта хранится отдельно от других блогов и общей базы.",
  loading: "Загружаю память…",
  error: "Не получилось загрузить память. Попробуй ещё раз.",
  saveError: "Не получилось сохранить. Попробуй ещё раз.",
  retry: "Повторить",
  note: "OKI берёт эти три слоя в каждом ответе, в хуках и в сценариях. Старый портрет никуда не делся: он разложен по слоям.",
  empty: "Слой пока пустой. Можно дописать самой или дождаться разбора.",
};
const EN: typeof RU = {
  title: "My memory",
  facts: "Facts about you",
  voice: "Voice and tone",
  stories: "Stories of reels that worked",
  save: "Save",
  saving: "Saving…",
  saved: "Saved",
  rebuild: "Rebuild from profile",
  pullBase: "Pull base expertise",
  pullingBase: "Pulling…",
  pulledBase: "Base expertise added",
  generalProfile: "General profile",
  inheritedHint: "Base expertise was inherited automatically - edits here stay scoped to this account.",
  isolatedHint: "This account has its own memory, separate from other accounts and the base profile.",
  loading: "Loading memory…",
  error: "Couldn't load memory. Try again.",
  saveError: "Couldn't save. Try again.",
  retry: "Retry",
  note: "OKI uses these three layers in every answer, hook and scenario. The old portrait is kept and split into the layers.",
  empty: "This layer is empty for now. You can write it yourself or wait for the breakdown.",
};

const blackBtn =
  "inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-foreground px-5 text-[15px] font-medium text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const EMPTY: MemoryLayers = { facts: "", voice: "", stories: "" };

/**
 * «Моя память»: три слоя. Поддерживает переключение по активному аккаунту OKI:
 * первый подключённый аккаунт наследует базовую экспертность, 2-й и следующие изолированы
 * с кнопкой «Подтянуть базовую экспертность».
 */
export function MemoryPortrait({
  lang,
  accounts,
  activeAccount: activeAccountProp,
}: {
  lang: "ru" | "en";
  accounts?: ChatAccount[] | undefined;
  activeAccount?: ChatAccount | null | undefined;
}) {
  const t = lang === "en" ? EN : RU;
  const load = useServerFn(getMemoryPortrait);
  const save = useServerFn(saveMemoryPortrait);
  const pullBase = useServerFn(pullBaseExpertiseToAccount);

  const [choice, setChoice] = useState<string | null | undefined>(() =>
    typeof window !== "undefined" ? readChatAccountChoice() : undefined,
  );

  useEffect(() => {
    return subscribeChatAccountChoice((nextId) => setChoice(nextId));
  }, []);

  const resolvedAccount = useMemo(() => {
    if (activeAccountProp !== undefined) return activeAccountProp;
    if (!accounts?.length) return null;
    return resolveChatAccount(accounts, choice);
  }, [activeAccountProp, accounts, choice]);

  const effectiveAccountId = resolvedAccount?.id ?? null;

  const [built, setBuilt] = useState<MemoryLayers>(EMPTY);
  const [base, setBase] = useState<MemoryLayers | null>(null);
  const [value, setValue] = useState<MemoryLayers>(EMPTY);
  const [canPullBase, setCanPullBase] = useState(false);
  const [inheritedFromBase, setInheritedFromBase] = useState(false);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [busy, setBusy] = useState(false);
  const [pullBusy, setPullBusy] = useState(false);
  const [msg, setMsg] = useState<"" | "saved" | "pulled" | "error">("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reload = useCallback(() => {
    setState("loading");
    setMsg("");
    void load({ data: { lang, ...(effectiveAccountId ? { accountId: effectiveAccountId } : {}) } })
      .then((res) => {
        if (!res.ok) {
          setState("error");
          return;
        }
        const next = res.savedLayers ?? res.builtLayers;
        setBuilt(res.builtLayers);
        setBase(next);
        setValue(next);
        setCanPullBase(Boolean(res.canPullBase));
        setInheritedFromBase(Boolean(res.inheritedFromBase));
        setState("ready");
      })
      .catch(() => setState("error"));
  }, [load, lang, effectiveAccountId]);

  useEffect(() => {
    reload();
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [reload]);

  const dirty = base !== null && (value.facts !== base.facts || value.voice !== base.voice || value.stories !== base.stories);
  const total = value.facts.length + value.voice.length + value.stories.length;

  async function onSave() {
    if (busy || !dirty) return;
    setBusy(true);
    setMsg("");
    try {
      const res = await save({
        data: {
          facts: value.facts,
          voice: value.voice,
          stories: value.stories,
          ...(effectiveAccountId ? { accountId: effectiveAccountId } : {}),
        },
      });
      if (!res.ok) {
        setMsg("error");
        return;
      }
      setBase(value);
      setMsg("saved");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setMsg(""), 3000);
    } catch {
      setMsg("error");
    } finally {
      setBusy(false);
    }
  }

  async function onPullBase() {
    if (!effectiveAccountId || pullBusy || busy) return;
    setPullBusy(true);
    setMsg("");
    try {
      const res = await pullBase({ data: { accountId: effectiveAccountId, lang } });
      if (!res.ok) {
        setMsg("error");
        return;
      }
      setBase(res.layers);
      setValue(res.layers);
      setCanPullBase(false);
      setInheritedFromBase(true);
      setMsg("pulled");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setMsg(""), 3000);
    } catch {
      setMsg("error");
    } finally {
      setPullBusy(false);
    }
  }

  const fields: { key: keyof MemoryLayers; label: string; testId: string }[] = [
    { key: "facts", label: t.facts, testId: "memory-portrait-text" },
    { key: "voice", label: t.voice, testId: "memory-layer-voice" },
    { key: "stories", label: t.stories, testId: "memory-layer-stories" },
  ];

  const showAccountBadge = Boolean(resolvedAccount || (accounts && accounts.length > 0));

  return (
    <section
      className="mt-5 min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5"
      data-testid="memory-portrait"
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <h2 className="text-[22px] font-semibold leading-tight">{t.title}</h2>
        {showAccountBadge && (
          <span
            data-testid="memory-active-account"
            className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border bg-muted px-3 py-1 text-[12.5px] font-medium text-foreground"
          >
            {resolvedAccount ? (
              <>
                <PlatformIcon platform={resolvedAccount.platform} className="size-3.5" />
                <span className="truncate">{accountHandle(resolvedAccount)}</span>
              </>
            ) : (
              <>
                <User className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{t.generalProfile}</span>
              </>
            )}
          </span>
        )}
      </div>

      {resolvedAccount && state === "ready" && (
        <p className="mt-2 text-[13px] leading-snug text-muted-foreground" data-testid="memory-account-scope-hint">
          {inheritedFromBase ? t.inheritedHint : t.isolatedHint}
        </p>
      )}

      {state === "loading" && (
        <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground" data-testid="memory-loading">
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          {t.loading}
        </p>
      )}
      {state === "error" && (
        <div className="mt-3 text-sm text-muted-foreground" data-testid="memory-error">
          <p>{t.error}</p>
          <button
            type="button"
            onClick={reload}
            className="mt-2 inline-flex min-h-10 cursor-pointer items-center rounded-full border border-border px-3 text-[14px] text-foreground hover:bg-muted"
          >
            {t.retry}
          </button>
        </div>
      )}
      {state === "ready" && (
        <>
          {canPullBase && effectiveAccountId && (
            <div className="mt-3">
              <button
                type="button"
                onClick={() => void onPullBase()}
                disabled={pullBusy || busy}
                data-testid="memory-pull-base"
                className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border border-border bg-muted px-3.5 text-[13.5px] font-medium text-foreground transition-colors hover:bg-muted/80 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {pullBusy ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="size-4" aria-hidden="true" />
                )}
                {pullBusy ? t.pullingBase : t.pullBase}
              </button>
            </div>
          )}

          {fields.map((field) => (
            <label key={field.key} className="mt-4 block min-w-0">
              <span className="text-[15px] font-medium">{field.label}</span>
              <textarea
                data-testid={field.testId}
                value={value[field.key]}
                maxLength={MEMORY_LAYER_MAX}
                placeholder={t.empty}
                onChange={(e) => {
                  setValue((cur) => ({ ...cur, [field.key]: e.target.value }));
                  setMsg("");
                }}
                spellCheck={false}
                className="mt-2 block h-[140px] w-full min-w-0 resize-y rounded-xl border border-border bg-background p-3 text-[16px] leading-relaxed text-foreground outline-none [overflow-wrap:anywhere] focus-visible:ring-2 focus-visible:ring-ring"
              />
            </label>
          ))}
          <div className="mt-2 flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <span className="text-[13px] tabular-nums text-muted-foreground" data-testid="memory-counter">
              {portraitCounter(total, lang)}
            </span>
            {(value.facts !== built.facts || value.voice !== built.voice || value.stories !== built.stories) &&
              (built.facts || built.voice || built.stories) && (
              <button
                type="button"
                onClick={() => {
                  setValue(built);
                  setMsg("");
                }}
                data-testid="memory-rebuild"
                className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border border-border px-3 text-[14px] hover:bg-muted"
              >
                <RotateCcw className="size-4" aria-hidden="true" />
                {t.rebuild}
              </button>
            )}
          </div>
          <div className="mt-3 flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={() => void onSave()}
              disabled={busy || !dirty}
              data-testid="memory-save"
              className={cn(blackBtn, "w-full sm:w-auto")}
            >
              {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <Check className="size-4" aria-hidden="true" />}
              {busy ? t.saving : t.save}
            </button>
            <p role="status" aria-live="polite" className="min-w-0 text-[14px]" data-testid="memory-status">
              {msg === "saved" && <span className="text-muted-foreground">{t.saved}</span>}
              {msg === "pulled" && <span className="text-muted-foreground">{t.pulledBase}</span>}
              {msg === "error" && <span className="text-destructive">{t.saveError}</span>}
            </p>
          </div>
          <p className="mt-4 text-[13px] leading-snug text-muted-foreground" data-testid="memory-note">
            {t.note}
          </p>
        </>
      )}
    </section>
  );
}
