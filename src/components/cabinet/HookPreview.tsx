import { EMPTY_PRODUCTION_TEXT_NOTE, productionTextBriefInput } from "@/lib/production-text-brief";
import { ProductionTextSource } from "./ProductionTextSource";
import { PlanErrorNote } from "./PlanLimitCard";
import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { LoaderCircle, RefreshCw, Sparkles } from "lucide-react";
import { Button, cabinetCtaClass, cabinetCtaLgClass, cabinetStickyBarClass } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Eyebrow } from "./ChoiceChip";
import { isImageType } from "@/lib/upload-queue";
import type { UploadedClip } from "./StartStep";
import { generateHookPreview, saveCodeWord } from "@/lib/hook-preview.functions";
import { createReelBatch } from "@/lib/reel-batches.functions";
import { HOOK_TEXT_MAX, codeWordCall, hookForVideo, normalizeCodeWord, optionalReward } from "@/lib/hook-text";
import { resolveCodeWords, resolveRewards, retargetHook, type CodeWordMode } from "@/lib/code-words";
import { CodeWordInput, CodeWordPicker, CodeWordRewardInput } from "./CodeWordPicker";
import type { Brief } from "@/lib/cabinet-content";
import { useLang } from "@/lib/i18n";
import { useT } from "@/lib/cabinet-i18n";
import { ReelStylePicker } from "./ReelStylePicker";
import { HookStatText } from "./HookStatText";
import { ScenarioPreview } from "./ScenarioPreview";
import type { ChatAccount } from "@/lib/chat-account";
import { selectedProductionAccount } from "@/lib/production-author-copy";
import { CONFIRMED_AUTHOR_SOURCE } from "./ProductionAuthorPicker";
import { ProductionVideoMemory } from "./ProductionVideoMemory";
import type { ReelStyle } from "@/lib/scenario-reels";

/**
 * Предпросмотр хуков перед сборкой: по одному на каждую подложку.
 * Хуки пишет сервер (AI или заготовки ниши), человек может поправить текст,
 * выбрать кодовое слово — одно на все, своё у каждого или без слова — или
 * перегенерировать. Призыв с кодовым словом только в подписи, на видео его нет.
 */
export function HookPreview({
  clips,
  brief,
  onCodeWord,
  onQueued,
  onBack,
  rewardPersistable = true,
  eyebrow,
  title,
  confirmLabel,
  codeWords = true,
  stickyBarClassName,
  styles = false,
  authorAccounts,
}: {
  clips: UploadedClip[];
  brief: Brief;
  onCodeWord: (patch: Pick<Brief, "codeWord" | "codeWordMode" | "codeWordReward">) => void;
  onQueued: () => void;
  onBack: () => void;
  /** false — колонки code_word_reward ещё нет (до миграции 0018). */
  rewardPersistable?: boolean;
  /** Воронка нового пользователя: свой номер шага, заголовок и «Собрать видео». */
  eyebrow?: string | undefined;
  title?: string | undefined;
  confirmLabel?: string | undefined;
  /**
   * false - воронка нового пользователя: без кодовых слов и «что получит подписчик».
   * Ролики собираются без слова, профиль не трогаем: слова добавляют потом в кабинете.
   */
  codeWords?: boolean;
  /** Своя липкая панель кнопки (в воронке нет нижних вкладок - кнопка у самого низа). */
  stickyBarClassName?: string | undefined;
  /** Кабинет: выбор «Простые ролики / Сценарные ролики». В воронке его нет. */
  styles?: boolean;
  authorAccounts?: readonly ChatAccount[];
}) {
  const { lang } = useLang();
  const t = useT();
  const generate = useServerFn(generateHookPreview);
  const queueBatch = useServerFn(createReelBatch);
  const storeCodeWord = useServerFn(saveCodeWord);
  const [mode, setMode] = useState<CodeWordMode>(codeWords ? brief.codeWordMode : "none");
  const [codeWord, setCodeWord] = useState(
    !codeWords || brief.codeWordMode === "none" ? "" : normalizeCodeWord(brief.codeWord),
  );
  const [reward, setReward] = useState(() => (codeWords ? optionalReward(brief.codeWordReward) : ""));
  /** Слова роликов в режиме «своё на каждый»; пустое — слово «на все». */
  const [words, setWords] = useState<string[]>(() => clips.map(() => ""));
  /** Офферы роликов в том же режиме; пустое — оффер «на все». */
  const [rewards, setRewards] = useState<string[]>(() => clips.map(() => ""));
  const [baseHooks, setHooks] = useState<string[]>(() => clips.map(() => ""));
  const [memorySource, setMemorySource] = useState("");
  const [memoryNote, setMemoryNote] = useState({ source: "", value: EMPTY_PRODUCTION_TEXT_NOTE });
  const activeMemorySource = memorySource === CONFIRMED_AUTHOR_SOURCE ? memorySource
    : selectedProductionAccount(authorAccounts ?? [], memorySource)?.id ?? "";
  const accountId = authorAccounts === undefined ? undefined
    : activeMemorySource && activeMemorySource !== CONFIRMED_AUTHOR_SOURCE ? activeMemorySource : null;
  const note = memoryNote.source === activeMemorySource ? memoryNote.value : EMPTY_PRODUCTION_TEXT_NOTE;
  const scopedInstagram = typeof accountId === "string";
  const useCodeWords = codeWords && !scopedInstagram;
  const wordMode = useCodeWords ? mode : "none";
  const scopeRun = useRef({ scope: activeMemorySource, generation: 0 });
  if (scopeRun.current.scope !== activeMemorySource)
    scopeRun.current = { scope: activeMemorySource, generation: scopeRun.current.generation + 1 };
  const [hooksScope, setHooksScope] = useState("");
  const shownHooks = hooksScope === activeMemorySource ? baseHooks : [];

  const [memoryTitles, setMemoryTitles] = useState<Record<string, { scope: string; text: string } | undefined>>({});
  const memoryTitle = (path: string) => {
    const source = activeMemorySource;
    const draft = memoryTitles[path];
    if (!draft || draft.scope !== source) return;
    if (source !== CONFIRMED_AUTHOR_SOURCE && !selectedProductionAccount(authorAccounts ?? [], source)) return;
    return draft.text;
  };
  const hooks = clips.map(({ path }, i) => memoryTitle(path) ?? shownHooks[i] ?? "");
  const [loading, setLoading] = useState<number | "all" | null>("all");
  const [source, setSource] = useState<"ai" | "templates" | null>(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [style, setStyle] = useState<ReelStyle>("simple");
  const effective = resolveCodeWords(wordMode, codeWord, words, clips.length);
  /** Какое слово сейчас стоит в каждом хуке — чтобы менять его на новое. */
  const applied = useRef<string[]>(effective);

  const request = useCallback(
    (word: string, perReel: string[] | null) =>
      generate({
        data: {
          ...productionTextBriefInput(brief, lang, accountId, note),
          codeWord: word,
          ...(perReel ? { codeWords: perReel } : {}),
          count: clips.length,
        },
      }),
    [generate, brief, clips.length, lang, accountId, note],
  );

  const regenerate = useCallback(
    async (index: number | "all", eff: string[]) => {
      const requested = scopeRun.current.generation;
      setLoading(index);
      setMemoryTitles((current) => index === "all" ? {} : { ...current, [clips[index]!.path]: undefined });
      setError("");
      try {
        const res = await request(wordMode === "none" ? "" : normalizeCodeWord(codeWord), wordMode === "per_reel" ? eff : null);
        if (scopeRun.current.generation !== requested) return;
        if ("error" in res && res.error) {
          setError(res.error);
          return;
        }
        setSource(res.source);
        setHooksScope(activeMemorySource);
        setHooks((current) => index === "all" ? res.hooks
          : clips.map((_, i) => i === index ? res.hooks[i] ?? ""
            : hooksScope === activeMemorySource ? current[i] ?? "" : ""));
        applied.current = index === "all" ? eff : applied.current.map((w, i) => (i === index ? eff[i]! : w));
      } catch {
        if (scopeRun.current.generation === requested) setError(t.hooks.errGenerate);
      } finally {
        setLoading(null);
      }
    },
    [request, t, wordMode, codeWord, clips, activeMemorySource, hooksScope],
  );

  useEffect(() => {
    void regenerate("all", effective);
    // Первые хуки — один раз при открытии экрана.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const changeMemorySource = (next: string) => {
    setMemorySource(next);
    setMemoryNote({ source: next, value: EMPTY_PRODUCTION_TEXT_NOTE });
    setMemoryTitles({});
    setHooks(clips.map(() => ""));
    setHooksScope(next);
    setSource(null);
    setError("");
  };
  useEffect(() => {
    if (memorySource && !activeMemorySource) {
      setMemorySource("");
      setMemoryNote({ source: "", value: EMPTY_PRODUCTION_TEXT_NOTE });
      setMemoryTitles({});
      setHooks(clips.map(() => ""));
      setHooksScope("");
      setSource(null);
      setError("");
    }
  }, [memorySource, activeMemorySource, clips]);

  useEffect(() => () => clips.forEach((c) => URL.revokeObjectURL(c.previewUrl)), [clips]);

  /** Слова поменялись: меняем их во всех хуках, не дожидаясь генерации. */
  function applyWords(nextMode = mode, nextWord = codeWord, nextWords = words) {
    const eff = resolveCodeWords(useCodeWords ? nextMode : "none", nextWord, nextWords, clips.length);
    // Снимок до обновления: функция в setHooks выполнится позже, когда ref уже новый.
    const prev = applied.current;
    setHooks((current) =>
      current.map((h, i) => (h ? retargetHook(h, prev[i] ?? eff[i]!, eff[i]!, lang, brief.tone) : h)),
    );
    applied.current = eff;
    if (!useCodeWords) return eff;
    onCodeWord({
      codeWord: nextMode === "none" ? "" : normalizeCodeWord(nextWord),
      codeWordMode: nextMode,
      codeWordReward: reward,
    });
    return eff;
  }

  async function confirm() {
    const eff = resolveCodeWords(wordMode, codeWord, words, clips.length);
    const final = hooks.map((h, i) => hookForVideo(memoryTitle(clips[i]!.path) === undefined
      ? retargetHook(h, applied.current[i] ?? eff[i]!, eff[i]!, lang, brief.tone)
      : h));
    setHooks((base) => base.map((h, i) => memoryTitle(clips[i]!.path) === undefined ? final[i]! : h));
    applied.current = eff;
    setSubmitting(true);
    setError("");
    try {
      const word = wordMode === "none" ? "" : normalizeCodeWord(codeWord);
      const gifts = resolveRewards(wordMode, reward, rewards, clips.length);
      if (useCodeWords) {
        void storeCodeWord({
          data: { ...(word ? { codeWord: word } : {}), mode, reward },
        }).catch(() => undefined);
        onCodeWord({ codeWord: word, codeWordMode: mode, codeWordReward: reward });
      }
      const result = await queueBatch({
        data: {
          assets: clips.map((c, i) => ({
            path: c.path,
            name: c.name,
            size: c.size,
            contentType: c.contentType,
            hookText: final[i]!,
            ...(eff[i] ? { codeWord: eff[i] } : {}),
            ...(gifts[i] ? { codeWordReward: gifts[i] } : {}),
          })),
          niche: scopedInstagram ? null : brief.niche || null,
          nicheSubtype: productionTextBriefInput(brief, lang, accountId, note).nicheSubtype,
          lang,
        },
      });
      if (!result.ok) {
        setError(t.serverError(result.error));
        return;
      }
      onQueued();
    } catch {
      setError(t.hooks.errStart);
    } finally {
      setSubmitting(false);
    }
  }

  const busy = loading !== null || submitting;

  return (
    <section className="max-w-[900px]">
      <Eyebrow>{eyebrow ?? t.hooks.eyebrow}</Eyebrow>
      <h1 className="mt-2 text-[32px] leading-tight">{title ?? t.hooks.title}</h1>
      {styles && <ReelStylePicker value={style} onChange={setStyle} disabled={submitting} />}

      {authorAccounts && (
        <div className="mt-3 max-w-[500px]">
          <ProductionTextSource accounts={authorAccounts} source={activeMemorySource} onSource={changeMemorySource}
            note={note} onNote={(value) => setMemoryNote({ source: activeMemorySource, value })}
            disabled={busy} />
        </div>
      )}
      {styles && style === "scenario" ? (
        <ScenarioPreview
          clips={clips}
          brief={brief}
          accountId={accountId}
          note={note}
          onQueued={onQueued}
          onBack={onBack}
          confirmLabel={confirmLabel}
          stickyBarClassName={stickyBarClassName}
        />
      ) : (
      <>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-end">
        {useCodeWords && (
        <CodeWordPicker
          mode={mode}
          word={codeWord}
          disabled={submitting}
          onMode={(next) => {
            setMode(next);
            applyWords(next);
          }}
          onWord={setCodeWord}
          onWordBlur={() => {
            const next = normalizeCodeWord(codeWord);
            setCodeWord(next);
            applyWords(mode, next);
          }}
          reward={reward}
          onReward={setReward}
          onRewardBlur={() => {
            const next = optionalReward(reward);
            setReward(next);
            onCodeWord({
              codeWord: mode === "none" ? "" : normalizeCodeWord(codeWord),
              codeWordMode: mode,
              codeWordReward: next,
            });
          }}
          rewardPersistable={rewardPersistable}
        />
        )}
        <Button
          variant="outline"
          size="lg"
          className={`h-12 sm:w-auto ${cabinetCtaLgClass}`}
          disabled={busy}
          onClick={() => void regenerate("all", applyWords())}
        >
          {loading === "all" ? <LoaderCircle className="animate-spin" /> : <RefreshCw />}{" "}
          {t.hooks.regenerateAll}
        </Button>
      </div>
      {source === "templates" && (
        <p className="mt-2 text-xs text-muted-foreground">{t.hooks.templates}</p>
      )}

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        {clips.map((clip, i) => (
          <div
            key={clip.path}
            className="flex flex-col gap-2 rounded-lg border border-border bg-card p-2"
          >
            <div className="relative aspect-[9/16] overflow-hidden rounded-md bg-muted">
              {isImageType(clip.contentType) ? (
                <img src={clip.previewUrl} alt="" className="size-full object-cover" />
              ) : (
                <video
                  src={clip.previewUrl}
                  poster={clip.posterUrl}
                  muted
                  playsInline
                  loop
                  autoPlay
                  preload="metadata"
                  className="size-full object-cover"
                />
              )}
              <div className="absolute inset-x-2 top-1/2 -translate-y-1/2 overflow-hidden rounded-md bg-black/55 p-2 text-center text-[13px] font-semibold leading-snug text-white shadow-[0_1px_8px_rgba(0,0,0,0.85)]">
                {loading === "all" || loading === i ? t.hooks.writing : <HookStatText text={hookForVideo(hooks[i] ?? "")} />}
              </div>
            </div>
            <label className="px-1 text-xs text-muted-foreground" htmlFor={`hook-${i}`}>
              {t.hooks.clipLabel(i + 1, clip.name)}
            </label>
            <Textarea
              id={`hook-${i}`}
              value={hooks[i]}
              maxLength={HOOK_TEXT_MAX}
              rows={3}
              disabled={loading === "all" || loading === i}
              onChange={(e) => {
                const text = e.target.value;
                if (memoryTitle(clip.path) !== undefined)
                  setMemoryTitles((cur) => ({ ...cur, [clip.path]: { scope: activeMemorySource, text } }));
                else {
                  setHooksScope(activeMemorySource);
                  setHooks((cur) => clips.map((_, j) => j === i ? text : hooksScope === activeMemorySource ? cur[j] ?? "" : ""));
                }
              }}
              className="text-sm"
            />
            {authorAccounts && activeMemorySource && (
              <ProductionVideoMemory
                accounts={authorAccounts}
                format="hook"
                value={activeMemorySource}
                showPicker={false}
                disabled={submitting || loading === "all" || loading === i}
                edited={hooks[i] ?? ""}
                onDraft={(scope, text) => setMemoryTitles((cur) => ({ ...cur, [clip.path]: { scope, text } }))}
              />
            )}
            {wordMode === "per_reel" && (
              <div className="grid gap-2">
                <CodeWordInput
                  index={i}
                  value={words[i] ?? ""}
                  fallback={codeWord}
                  disabled={submitting}
                  onChange={(value) => setWords((cur) => cur.map((w, j) => (j === i ? value : w)))}
                  onBlur={() => applyWords()}
                />
                <CodeWordRewardInput
                  index={i}
                  value={rewards[i] ?? ""}
                  fallback={reward}
                  disabled={submitting}
                  persistable={rewardPersistable}
                  onChange={(value) => setRewards((cur) => cur.map((w, j) => (j === i ? value : w)))}
                />
              </div>
            )}
            {mode !== "none" && effective[i] && hooks[i] && (
              <p className="px-1 text-xs text-muted-foreground">
                {t.hooks.captionHint(
                  codeWordCall(
                    effective[i]!,
                    lang,
                    brief.tone,
                    resolveRewards(mode, reward, rewards, hooks.length)[i],
                  ),
                )}
              </p>
            )}
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => void regenerate(i, applyWords())}
            >
              {loading === i ? <LoaderCircle className="animate-spin" /> : <RefreshCw />}{" "}
              {t.hooks.another}
            </Button>
          </div>
        ))}
      </div>

      <PlanErrorNote error={error} />

      {/* «Собрать готовые ролики» прилипает к низу экрана, как «Собрать» в охватных. */}
      <div className={stickyBarClassName ?? cabinetStickyBarClass} data-sticky-cta="">
        <Button
          variant="hero"
          size="xl"
          className={`sm:w-auto ${cabinetCtaClass}`}
          disabled={busy || hooks.some((h) => !h.trim())}
          onClick={() => void confirm()}
        >
          {submitting ? <LoaderCircle className="animate-spin" /> : <Sparkles />}{" "}
          {confirmLabel ?? t.hooks.confirm(clips.length)}
        </Button>
      </div>
      <Button variant="outline" size="xl" className={`mt-3 sm:w-auto ${cabinetCtaClass}`} disabled={submitting} onClick={onBack}>
        {t.hooks.replace}
      </Button>
      </>
      )}
    </section>
  );
}
