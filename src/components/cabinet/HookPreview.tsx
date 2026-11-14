import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { LoaderCircle, RefreshCw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Eyebrow, Lead } from "./ChoiceChip";
import type { UploadedClip } from "./StartStep";
import { generateHookPreview, saveCodeWord } from "@/lib/hook-preview.functions";
import { createReelBatch } from "@/lib/reel-batches.functions";
import { CODE_WORD_MAX, HOOK_TEXT_MAX, normalizeCodeWord, withCodeWord } from "@/lib/hook-text";
import { reelWord, type Brief } from "@/lib/cabinet-content";

function lang(): "ru" | "en" {
  return (localStorage.getItem("reels-lang") ?? navigator.language).toLowerCase().startsWith("en")
    ? "en"
    : "ru";
}

/**
 * Предпросмотр хуков перед сборкой: по одному на каждую подложку.
 * Хуки пишет сервер (AI или заготовки ниши), человек может поправить текст,
 * сменить кодовое слово или перегенерировать. Подтверждение создаёт партию.
 */
export function HookPreview({
  clips,
  brief,
  notes,
  onCodeWord,
  onQueued,
  onBack,
}: {
  clips: UploadedClip[];
  brief: Brief;
  notes: string[];
  onCodeWord: (codeWord: string) => void;
  onQueued: () => void;
  onBack: () => void;
}) {
  const generate = useServerFn(generateHookPreview);
  const queueBatch = useServerFn(createReelBatch);
  const storeCodeWord = useServerFn(saveCodeWord);
  const [codeWord, setCodeWord] = useState(normalizeCodeWord(brief.codeWord));
  const [hooks, setHooks] = useState<string[]>(() => clips.map(() => ""));
  const [loading, setLoading] = useState<number | "all" | null>("all");
  const [source, setSource] = useState<"ai" | "templates" | null>(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const request = useCallback(
    (word: string) =>
      generate({
        data: {
          niche: brief.niche || null,
          codeWord: word,
          product: brief.product.slice(0, 200),
          audience: brief.audience.slice(0, 200),
          tone: brief.tone,
          notes: notes.slice(0, 5).map((n) => n.slice(0, 300)),
          lang: lang(),
          count: clips.length,
        },
      }),
    [generate, brief, notes, clips.length],
  );

  const regenerate = useCallback(
    async (index: number | "all", word: string) => {
      setLoading(index);
      setError("");
      try {
        const res = await request(word);
        setSource(res.source);
        setHooks((current) =>
          index === "all" ? res.hooks : current.map((h, i) => (i === index ? res.hooks[i]! : h)),
        );
      } catch {
        setError("Не получилось написать хуки. Попробуй ещё раз.");
      } finally {
        setLoading(null);
      }
    },
    [request],
  );

  useEffect(() => {
    void regenerate("all", codeWord);
    // Первые хуки — один раз при открытии экрана.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => clips.forEach((c) => URL.revokeObjectURL(c.previewUrl)), [clips]);

  /** Новое кодовое слово: подставляем его во все хуки, не дожидаясь генерации. */
  function applyCodeWord() {
    const next = normalizeCodeWord(codeWord);
    const previous = normalizeCodeWord(brief.codeWord);
    setCodeWord(next);
    setHooks((current) =>
      current.map((h) => withCodeWord(h.split(previous).join(next), next, lang(), brief.tone)),
    );
    onCodeWord(next);
  }

  async function confirm() {
    const word = normalizeCodeWord(codeWord);
    const final = hooks.map((h) => withCodeWord(h, word, lang(), brief.tone));
    setHooks(final);
    setSubmitting(true);
    setError("");
    try {
      void storeCodeWord({ data: { codeWord: word } }).catch(() => undefined);
      onCodeWord(word);
      const result = await queueBatch({
        data: {
          assets: clips.map((c, i) => ({
            path: c.path,
            name: c.name,
            size: c.size,
            contentType: c.contentType,
            hookText: final[i]!,
          })),
          niche: brief.niche || null,
          lang: lang(),
        },
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onQueued();
    } catch {
      setError("Не удалось запустить сборку. Проверь соединение и попробуй ещё раз.");
    } finally {
      setSubmitting(false);
    }
  }

  const busy = loading !== null || submitting;

  return (
    <section className="max-w-[900px]">
      <Eyebrow>Шаг 2 из 3 · хуки</Eyebrow>
      <h1 className="mt-2 text-[32px] leading-tight">Хуки для твоих подложек</h1>
      <Lead>
        Это текст на первом кадре. В каждом хуке есть кодовое слово: зритель пишет его в
        комментариях. Поправь текст, если хочешь, и запускай сборку.
      </Lead>

      <div className="mt-6 flex max-w-[520px] flex-col gap-2 sm:flex-row sm:items-end">
        <label className="flex flex-1 flex-col gap-1.5 text-sm text-muted-foreground">
          Кодовое слово
          <Input
            value={codeWord}
            maxLength={CODE_WORD_MAX}
            onChange={(e) => setCodeWord(e.target.value)}
            onBlur={applyCodeWord}
            className="h-12 uppercase"
          />
        </label>
        <Button
          variant="outline"
          size="lg"
          className="h-12"
          disabled={busy}
          onClick={() => {
            applyCodeWord();
            void regenerate("all", normalizeCodeWord(codeWord));
          }}
        >
          {loading === "all" ? <LoaderCircle className="animate-spin" /> : <RefreshCw />}{" "}
          Перегенерировать все
        </Button>
      </div>
      {source === "templates" && (
        <p className="mt-2 text-xs text-muted-foreground">
          Генерация сейчас недоступна — подставили проверенные заготовки под нишу.
        </p>
      )}

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        {clips.map((clip, i) => (
          <div
            key={clip.path}
            className="flex flex-col gap-2 rounded-lg border border-border bg-card p-2"
          >
            <div className="relative aspect-[9/16] overflow-hidden rounded-md bg-muted">
              <video
                src={clip.previewUrl}
                muted
                playsInline
                loop
                autoPlay
                preload="metadata"
                className="size-full object-cover"
              />
              <div className="absolute inset-x-2 bottom-3 rounded-md bg-black/55 p-2 text-center text-[13px] font-semibold leading-snug text-white">
                {loading === "all" || loading === i ? "Пишем хук…" : hooks[i]}
              </div>
            </div>
            <label className="px-1 text-xs text-muted-foreground" htmlFor={`hook-${i}`}>
              Подложка {i + 1} · {clip.name}
            </label>
            <Textarea
              id={`hook-${i}`}
              value={hooks[i]}
              maxLength={HOOK_TEXT_MAX}
              rows={3}
              disabled={loading === "all" || loading === i}
              onChange={(e) => setHooks((cur) => cur.map((h, j) => (j === i ? e.target.value : h)))}
              className="text-sm"
            />
            {hooks[i] && !hooks[i]!.toUpperCase().includes(normalizeCodeWord(codeWord)) && (
              <p className="px-1 text-xs text-destructive">
                Нет кодового слова — допишем при запуске.
              </p>
            )}
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => void regenerate(i, normalizeCodeWord(codeWord))}
            >
              {loading === i ? <LoaderCircle className="animate-spin" /> : <RefreshCw />} Другой
              вариант
            </Button>
          </div>
        ))}
      </div>

      {error && (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <Button
          variant="hero"
          size="xl"
          disabled={busy || hooks.some((h) => !h.trim())}
          onClick={() => void confirm()}
        >
          {submitting ? <LoaderCircle className="animate-spin" /> : <Sparkles />} Всё верно, собрать{" "}
          {clips.length} {reelWord(clips.length)}
        </Button>
        <Button variant="outline" size="xl" disabled={submitting} onClick={onBack}>
          Заменить подложки
        </Button>
      </div>
    </section>
  );
}
