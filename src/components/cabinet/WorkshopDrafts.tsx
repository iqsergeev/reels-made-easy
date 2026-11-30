import { useCallback, useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  Bot,
  Check,
  Film,
  Hammer,
  Library,
  LoaderCircle,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Zap,
} from "lucide-react";
import { Button, cabinetCtaLgClass } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useLang } from "@/lib/i18n";
import { useT } from "@/lib/cabinet-i18n";
import { cleanSubtype, type Brief } from "@/lib/cabinet-content";
import {
  CODE_WORD_MAX,
  CODE_WORD_REWARD_MAX,
  HOOK_TEXT_MAX,
  hookForVideo,
  optionalCodeWord,
  reelCaption,
} from "@/lib/hook-text";
import { SCENARIO_CAPTION_MAX } from "@/lib/scenario-reels";
import { generateHookPreview } from "@/lib/hook-preview.functions";
import type { ReachBacking } from "@/lib/reach-section.functions";
import {
  addWorkshopDrafts,
  buildWorkshopDrafts,
  deleteWorkshopDraft,
  listWorkshopDrafts,
  updateWorkshopDraft,
} from "@/lib/workshop-drafts.functions";
import {
  WORKSHOP_ADD_MAX,
  draftReady,
  visibleDrafts,
  type WorkshopDraft,
} from "@/lib/workshop-drafts";
import { BackingThumb } from "./BackingThumb";
import { useKeywordBotCovers } from "./keyword-bots/words-context";

export type WorkshopAutoBuild = {
  /** Автопилот включён и открыт. */
  enabled: boolean;
  /** Автопилот ещё закрыт (нет первых роликов или оплаты). */
  locked: boolean;
  onOpen: () => void;
};

/**
 * «Цех» - заготовки, которые ещё не собраны (0054): подложка, текст на видео, описание,
 * кодовое слово и то, что получит подписчик. «Собрать ролик» ставит их в обычную очередь
 * сборки, готовый ролик попадает в «Библиотеку». Автосборка - это автопилот: здесь только
 * его состояние и ссылка на настройки, логика автопилота не меняется.
 */
export function WorkshopDrafts({
  backings,
  brief,
  autoBuild,
  activeBatches,
  onQueued,
  onOpenLibrary,
  onOpenPlan,
}: {
  backings: readonly ReachBacking[];
  brief: Brief;
  autoBuild?: WorkshopAutoBuild | undefined;
  /** Сколько партий сейчас в работе: меняется - перечитываем статусы заготовок. */
  activeBatches: number;
  onQueued: () => void;
  onOpenLibrary: () => void;
  /** Демо закончилось - кнопка «Оформить подписку» рядом с ошибкой сборки. */
  onOpenPlan?: (() => void) | undefined;
}) {
  const t = useT();
  const w = t.workshop;
  const { lang } = useLang();
  const list = useServerFn(listWorkshopDrafts);
  const add = useServerFn(addWorkshopDrafts);
  const build = useServerFn(buildWorkshopDrafts);
  const generate = useServerFn(generateHookPreview);

  const [drafts, setDrafts] = useState<WorkshopDraft[] | null>(null);
  const [state, setState] = useState<"ok" | "load" | "not_ready">("ok");
  const [picking, setPicking] = useState(false);
  const [building, setBuilding] = useState<string[] | null>(null);
  const [error, setError] = useState("");
  const [queuedNote, setQueuedNote] = useState(0);
  const [needPlan, setNeedPlan] = useState(false);

  const reload = useCallback(async () => {
    try {
      const res = await list();
      if (res.ok) {
        setDrafts(res.drafts);
        setState("ok");
      } else setState(res.error);
    } catch {
      setState("load");
    }
  }, [list]);

  useEffect(() => {
    void reload();
  }, [reload, activeBatches]);

  // Пока что-то собирается, раз в 20 секунд сверяем статусы (как обновляется «Сейчас в работе»).
  const hasBuilding = Boolean(drafts?.some((d) => d.status === "building"));
  useEffect(() => {
    if (!hasBuilding) return;
    const id = window.setInterval(() => void reload(), 20000);
    return () => window.clearInterval(id);
  }, [hasBuilding, reload]);

  const byPath = useMemo(() => new Map(backings.map((b) => [b.path, b])), [backings]);
  const shown = useMemo(() => visibleDrafts(drafts ?? [], Date.now()), [drafts]);
  const pending = shown.filter((d) => d.status !== "built");
  const built = shown.filter((d) => d.status === "built");
  const ready = pending.filter(draftReady);

  const runBuild = async (ids: string[]) => {
    setBuilding(ids);
    setError("");
    setNeedPlan(false);
    try {
      const res = await build({ data: { ids, niche: brief.niche || null, lang } });
      if (res.drafts) setDrafts(res.drafts);
      if (res.ok) {
        setQueuedNote(res.built);
        onQueued();
      } else {
        if (res.built) {
          setQueuedNote(res.built);
          onQueued();
        }
        setError(res.error);
        setNeedPlan(Boolean(res.paymentRequired));
      }
    } catch {
      setError(w.buildError);
    } finally {
      setBuilding(null);
    }
  };

  const addDrafts = async (picked: ReachBacking[]) => {
    const codeWord = brief.codeWordMode === "none" ? "" : optionalCodeWord(brief.codeWord);
    const reward = brief.codeWordMode === "none" ? "" : brief.codeWordReward;
    let hooks: string[] = [];
    try {
      const res = await generate({
        data: {
          niche: brief.niche || null,
          nicheSubtype: cleanSubtype(brief.niche, brief.nicheSubtype),
          codeWord: codeWord || "",
          product: brief.product.slice(0, 200),
          audience: brief.audience.slice(0, 200),
          tone: brief.tone,
          notes: brief.notes.slice(0, 5).map((n) => n.slice(0, 300)),
          about: brief.about.slice(0, 600),
          lang,
          count: picked.length,
        },
      });
      if ("unpackRequired" in res && res.unpackRequired) return res.error;
      hooks = res.hooks;
    } catch {
      // Без текста заготовка всё равно добавится: текст можно написать самому или нажать «Другой текст».
    }
    const res = await add({
      data: {
        items: picked.map((b, i) => ({
          path: b.path,
          name: b.name,
          size: b.size,
          contentType: b.contentType,
          hookText: hookForVideo(hooks[i] ?? ""),
          caption: "",
          codeWord,
          reward,
        })),
      },
    });
    if (!res.ok) return res.error;
    setDrafts(res.drafts);
    setState("ok");
    return "";
  };

  return (
    <section
      className="mb-8 min-w-0 max-w-[1100px]"
      aria-labelledby="workshop-drafts-title"
      data-testid="workshop-drafts"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 id="workshop-drafts-title" className="text-[24px] leading-tight sm:text-[28px]">
            {w.title}
            {pending.length > 0 && (
              <span className="ml-2 align-middle text-base text-muted-foreground">
                {pending.length}
              </span>
            )}
          </h2>
          <p className="mt-1 max-w-[640px] text-sm text-muted-foreground">{w.subtitle}</p>
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <Button
            variant="outline"
            size="lg"
            className={cn("sm:w-auto", cabinetCtaLgClass)}
            onClick={() => setPicking(true)}
            data-testid="workshop-add"
          >
            <Plus /> {w.add}
          </Button>
          {ready.length > 1 && (
            <Button
              variant="hero"
              size="lg"
              className={cn("sm:w-auto", cabinetCtaLgClass)}
              disabled={building !== null}
              onClick={() => void runBuild(ready.map((d) => d.id))}
              data-testid="workshop-build-all"
            >
              {building && building.length > 1 ? (
                <LoaderCircle className="animate-spin" />
              ) : (
                <Sparkles />
              )}{" "}
              {w.buildAll(ready.length)}
            </Button>
          )}
        </div>
      </div>

      {autoBuild && <AutoBuildRow auto={autoBuild} />}

      {error && (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
          <p role="alert" className="min-w-0 text-sm text-destructive">
            {error}
          </p>
          {needPlan && onOpenPlan && (
            <Button
              variant="hero"
              size="sm"
              className="w-full shrink-0 sm:w-auto"
              onClick={onOpenPlan}
              data-testid="workshop-open-plan"
            >
              {t.subscribeBar.button}
            </Button>
          )}
        </div>
      )}
      {queuedNote > 0 && !error && (
        <p className="mt-3 text-sm text-muted-foreground" aria-live="polite">
          {w.queuedLine(queuedNote)}. {w.buildingNote}
        </p>
      )}

      {state === "load" && drafts === null && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card p-4 text-sm">
          <span>{w.loadError}</span>
          <Button variant="outline" size="sm" onClick={() => void reload()}>
            <RefreshCw /> {w.retry}
          </Button>
        </div>
      )}
      {state === "not_ready" && (
        <p className="mt-4 rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
          {w.notReady}
        </p>
      )}

      {drafts === null && state === "ok" && (
        <div className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin" /> {t.nav.loading}
        </div>
      )}

      {drafts !== null && pending.length === 0 && (
        <div className="mt-4 flex flex-col items-start gap-3 rounded-lg border border-dashed border-border bg-card p-4 text-sm text-muted-foreground sm:flex-row sm:items-center">
          <Hammer className="size-5 shrink-0" aria-hidden="true" />
          <span className="min-w-0">{w.empty}</span>
        </div>
      )}

      {pending.length > 0 && (
        <ul className="mt-4 grid min-w-0 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {pending.map((d) => (
            <li key={d.id} className="min-w-0">
              <DraftCard
                draft={d}
                backing={byPath.get(d.path)}
                brief={brief}
                busy={building !== null && building.includes(d.id)}
                buildDisabled={building !== null}
                onBuild={() => void runBuild([d.id])}
                onChange={(next) =>
                  setDrafts((cur) => (cur ?? []).map((x) => (x.id === next.id ? next : x)))
                }
                onRemoved={() => setDrafts((cur) => (cur ?? []).filter((x) => x.id !== d.id))}
              />
            </li>
          ))}
        </ul>
      )}

      {built.length > 0 && (
        <div className="mt-4 flex flex-col gap-3 rounded-lg border border-border bg-card p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
          <span className="flex min-w-0 items-center gap-2">
            <Check className="size-4 shrink-0 text-brand" aria-hidden="true" />
            {w.builtLine(built.length)}
          </span>
          <Button
            variant="outline"
            size="sm"
            className="w-full sm:w-auto"
            onClick={onOpenLibrary}
            data-testid="workshop-open-library"
          >
            <Library /> {w.openLibrary}
          </Button>
        </div>
      )}

      <PickBackingsDialog
        open={picking}
        backings={backings}
        onClose={() => setPicking(false)}
        onConfirm={async (picked) => {
          const err = await addDrafts(picked);
          if (!err) setPicking(false);
          return err;
        }}
      />
    </section>
  );
}

function AutoBuildRow({ auto }: { auto: WorkshopAutoBuild }) {
  const w = useT().workshop;
  const text = auto.locked ? w.autoLocked : auto.enabled ? w.autoOn : w.autoOff;
  return (
    <div
      className="mt-4 flex flex-col gap-3 rounded-lg border border-border bg-card p-4 text-sm sm:flex-row sm:items-center sm:justify-between"
      data-testid="workshop-autobuild"
    >
      <div className="flex min-w-0 items-start gap-3">
        <span
          className={cn(
            "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full",
            auto.enabled && !auto.locked
              ? "bg-peach text-peach-foreground"
              : "bg-muted text-muted-foreground",
          )}
          aria-hidden="true"
        >
          <Zap className="size-4" />
        </span>
        <div className="min-w-0">
          <p className="font-semibold">{w.autoTitle}</p>
          <p className="text-muted-foreground">{text}</p>
        </div>
      </div>
      <Button
        variant="outline"
        size="sm"
        className="w-full shrink-0 sm:w-auto"
        onClick={auto.onOpen}
      >
        {w.autoSettings}
      </Button>
    </div>
  );
}

function DraftPreview({
  draft,
  backing,
  text,
}: {
  draft: WorkshopDraft;
  backing: ReachBacking | undefined;
  text: string;
}) {
  const w = useT().workshop;
  return (
    <div
      className="relative aspect-[9/16] w-24 shrink-0 overflow-hidden rounded-md bg-muted sm:w-28"
      aria-label={w.previewAria(draft.name)}
      role="img"
    >
      {backing ? (
        <BackingThumb backing={backing} />
      ) : (
        <span className="flex size-full items-center justify-center text-muted-foreground">
          <Film className="size-6" aria-hidden="true" />
        </span>
      )}
      {text && (
        <div className="absolute inset-x-1 top-1/2 -translate-y-1/2 rounded bg-black/55 p-1 text-center text-[9px] font-semibold leading-tight text-white shadow-[0_1px_8px_rgba(0,0,0,0.85)] sm:text-[10px]">
          {hookForVideo(text)}
        </div>
      )}
    </div>
  );
}

function DraftCard({
  draft,
  backing,
  brief,
  busy,
  buildDisabled,
  onBuild,
  onChange,
  onRemoved,
}: {
  draft: WorkshopDraft;
  backing: ReachBacking | undefined;
  brief: Brief;
  busy: boolean;
  buildDisabled: boolean;
  onBuild: () => void;
  onChange: (next: WorkshopDraft) => void;
  onRemoved: () => void;
}) {
  const t = useT();
  const w = t.workshop;
  const { lang } = useLang();
  const update = useServerFn(updateWorkshopDraft);
  const remove = useServerFn(deleteWorkshopDraft);
  const generate = useServerFn(generateHookPreview);
  const [hook, setHook] = useState(draft.hookText);
  const [caption, setCaption] = useState(draft.caption);
  const [word, setWord] = useState(draft.codeWord);
  const [reward, setReward] = useState(draft.reward);
  const [saving, setSaving] = useState(false);
  const [writing, setWriting] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [err, setErr] = useState("");
  const locked = draft.status !== "draft";
  const covered = useKeywordBotCovers(optionalCodeWord(word));

  useEffect(() => {
    setHook(draft.hookText);
    setCaption(draft.caption);
    setWord(draft.codeWord);
    setReward(draft.reward);
  }, [draft.id, draft.hookText, draft.caption, draft.codeWord, draft.reward]);

  const save = async (patch: {
    hookText?: string;
    caption?: string;
    codeWord?: string;
    reward?: string;
  }) => {
    const changed =
      (patch.hookText !== undefined && patch.hookText !== draft.hookText) ||
      (patch.caption !== undefined && patch.caption !== draft.caption) ||
      (patch.codeWord !== undefined && optionalCodeWord(patch.codeWord) !== draft.codeWord) ||
      (patch.reward !== undefined && patch.reward !== draft.reward);
    if (!changed || locked) return;
    setSaving(true);
    setErr("");
    try {
      const res = await update({ data: { id: draft.id, ...patch } });
      if (res.ok) onChange(res.draft);
      else setErr(res.error);
    } catch {
      setErr(w.saveError);
    } finally {
      setSaving(false);
    }
  };

  const another = async () => {
    setWriting(true);
    setErr("");
    try {
      const res = await generate({
        data: {
          niche: brief.niche || null,
          nicheSubtype: cleanSubtype(brief.niche, brief.nicheSubtype),
          codeWord: optionalCodeWord(word),
          product: brief.product.slice(0, 200),
          audience: brief.audience.slice(0, 200),
          tone: brief.tone,
          notes: brief.notes.slice(0, 5).map((n) => n.slice(0, 300)),
          about: brief.about.slice(0, 600),
          lang,
          count: 1,
        },
      });
      if ("unpackRequired" in res && res.unpackRequired) {
        setErr(res.error);
        return;
      }
      const next = hookForVideo(res.hooks[0] ?? "");
      if (next) {
        setHook(next);
        await save({ hookText: next });
      }
    } catch {
      setErr(w.generateError);
    } finally {
      setWriting(false);
    }
  };

  const autoCaption = reelCaption(hook, word, lang, brief.tone, reward);
  const status =
    draft.status === "building"
      ? w.statusBuilding
      : draft.status === "built"
        ? w.statusBuilt
        : w.statusDraft;
  const fieldId = (k: string) => `wd-${draft.id}-${k}`;

  return (
    <article
      className="flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-card p-3"
      data-testid="workshop-draft"
      data-status={draft.status}
    >
      <div className="flex min-w-0 gap-3">
        <DraftPreview draft={draft} backing={backing} text={writing ? w.writing : hook} />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex min-w-0 items-center justify-between gap-2">
            <span
              className={cn(
                "inline-flex min-w-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold",
                draft.status === "building"
                  ? "bg-peach text-peach-foreground"
                  : "bg-muted text-muted-foreground",
              )}
            >
              {draft.status === "building" && (
                <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
              )}
              <span className="truncate">{status}</span>
            </span>
            {saving && <span className="text-[11px] text-muted-foreground">{w.saving}</span>}
          </div>
          <label htmlFor={fieldId("hook")} className="text-xs text-muted-foreground">
            {w.hookLabel}
          </label>
          <Textarea
            id={fieldId("hook")}
            value={hook}
            maxLength={HOOK_TEXT_MAX}
            rows={3}
            disabled={locked || writing}
            onChange={(e) => setHook(e.target.value)}
            onBlur={() => void save({ hookText: hook })}
            className="min-h-0 text-sm"
          />
          {!locked && (
            <Button
              variant="ghost"
              size="sm"
              className="self-start px-2"
              disabled={writing}
              onClick={() => void another()}
            >
              {writing ? <LoaderCircle className="animate-spin" /> : <RefreshCw />} {w.another}
            </Button>
          )}
        </div>
      </div>

      {draft.failed && draft.status === "draft" && (
        <p className="text-xs text-destructive">{w.failed}</p>
      )}

      <div className="grid min-w-0 gap-2 sm:grid-cols-2">
        <div className="min-w-0">
          <label htmlFor={fieldId("word")} className="text-xs text-muted-foreground">
            {w.codeWordLabel}
          </label>
          <Input
            id={fieldId("word")}
            value={word}
            maxLength={CODE_WORD_MAX + 4}
            placeholder={w.codeWordPlaceholder}
            disabled={locked}
            onChange={(e) => setWord(e.target.value)}
            onBlur={() => {
              const next = optionalCodeWord(word);
              setWord(next);
              void save({ codeWord: next });
            }}
            className="mt-1 uppercase placeholder:normal-case"
          />
        </div>
        <div className="min-w-0">
          <label htmlFor={fieldId("reward")} className="text-xs text-muted-foreground">
            {w.rewardLabel}
          </label>
          <Input
            id={fieldId("reward")}
            value={reward}
            maxLength={CODE_WORD_REWARD_MAX}
            placeholder={w.rewardPlaceholder}
            disabled={locked || !optionalCodeWord(word)}
            onChange={(e) => setReward(e.target.value)}
            onBlur={() => void save({ reward })}
            className="mt-1"
          />
        </div>
      </div>
      {optionalCodeWord(word) && (
        <p
          className="flex min-w-0 items-start gap-1.5 text-xs text-muted-foreground"
          data-testid="workshop-bot-hint"
        >
          <Bot className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0">{covered ? w.botCovers : t.keywordBots.workshopHint}</span>
        </p>
      )}

      <div className="min-w-0">
        <label htmlFor={fieldId("caption")} className="text-xs text-muted-foreground">
          {w.captionLabel}
        </label>
        <Textarea
          id={fieldId("caption")}
          value={caption}
          maxLength={SCENARIO_CAPTION_MAX}
          rows={2}
          placeholder={autoCaption}
          disabled={locked}
          onChange={(e) => setCaption(e.target.value)}
          onBlur={() => void save({ caption })}
          className="mt-1 min-h-0 text-sm"
        />
        {!caption.trim() && !locked && (
          <p className="mt-1 text-[11px] text-muted-foreground">{w.captionAuto}</p>
        )}
      </div>

      {err && (
        <p role="alert" className="text-xs text-destructive">
          {err}
        </p>
      )}

      {draft.status === "building" ? (
        <p className="text-xs text-muted-foreground">{w.buildingNote}</p>
      ) : (
        <div className="flex min-w-0 flex-wrap gap-2">
          <Button
            variant="hero"
            size="lg"
            className={cn("flex-1 sm:flex-none", cabinetCtaLgClass, "w-auto")}
            disabled={buildDisabled || saving || writing || !hook.trim()}
            onClick={async () => {
              // Сначала сохраняем то, что ещё не ушло по blur.
              await save({ hookText: hook, caption, codeWord: optionalCodeWord(word), reward });
              onBuild();
            }}
            data-testid="workshop-build"
          >
            {busy ? <LoaderCircle className="animate-spin" /> : <Sparkles />} {w.build}
          </Button>
          <Button
            variant="ghost"
            size="lg"
            className="shrink-0 text-muted-foreground"
            disabled={removing || busy}
            aria-label={w.removeAria(draft.name)}
            onClick={async () => {
              setRemoving(true);
              try {
                const res = await remove({ data: { id: draft.id } });
                if (res.ok) onRemoved();
                else setErr(res.error ?? w.saveError);
              } catch {
                setErr(w.saveError);
              } finally {
                setRemoving(false);
              }
            }}
          >
            {removing ? <LoaderCircle className="animate-spin" /> : <Trash2 />} {w.remove}
          </Button>
        </div>
      )}
    </article>
  );
}

function PickBackingsDialog({
  open,
  backings,
  onClose,
  onConfirm,
}: {
  open: boolean;
  backings: readonly ReachBacking[];
  onClose: () => void;
  onConfirm: (picked: ReachBacking[]) => Promise<string>;
}) {
  const w = useT().workshop;
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (open) {
      setPicked([]);
      setErr("");
    }
  }, [open]);
  const videos = backings.filter((b) => b.contentType.startsWith("video/"));
  const toggle = (path: string) =>
    setPicked((cur) =>
      cur.includes(path)
        ? cur.filter((p) => p !== path)
        : cur.length >= WORKSHOP_ADD_MAX
          ? cur
          : [...cur, path],
    );
  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent
        className="flex max-h-[90dvh] w-[min(94vw,560px)] max-w-none flex-col gap-3 overflow-hidden p-4 pt-10"
        aria-describedby={undefined}
      >
        <DialogTitle className="text-lg">{w.addTitle}</DialogTitle>
        <p className="text-sm text-muted-foreground">{w.addHint}</p>
        {videos.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
            {w.addEmpty}
          </p>
        ) : (
          <ul
            className="grid min-h-0 grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-4"
            data-testid="workshop-pick-list"
          >
            {videos.map((b) => {
              const on = picked.includes(b.path);
              return (
                <li key={b.path} className="min-w-0">
                  <button
                    type="button"
                    aria-pressed={on}
                    aria-label={b.name}
                    disabled={busy}
                    onClick={() => toggle(b.path)}
                    className={cn(
                      "relative block aspect-[9/16] w-full cursor-pointer overflow-hidden rounded-md border-2 bg-muted",
                      on ? "border-peach" : "border-transparent",
                    )}
                  >
                    <BackingThumb backing={b} />
                    {on && (
                      <span className="absolute right-1 top-1 flex size-6 items-center justify-center rounded-full bg-peach text-peach-foreground">
                        <Check className="size-4" aria-hidden="true" />
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {err && (
          <p role="alert" className="text-sm text-destructive">
            {err}
          </p>
        )}
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <Button
            variant="outline"
            size="lg"
            className={cn("sm:w-auto", cabinetCtaLgClass)}
            disabled={busy}
            onClick={onClose}
          >
            {w.cancel}
          </Button>
          <Button
            variant="hero"
            size="lg"
            className={cn("sm:w-auto", cabinetCtaLgClass)}
            disabled={busy || picked.length === 0}
            data-testid="workshop-pick-confirm"
            onClick={async () => {
              setBusy(true);
              setErr("");
              try {
                const sel = picked
                  .map((p) => videos.find((b) => b.path === p))
                  .filter((b): b is ReachBacking => Boolean(b));
                const res = await onConfirm(sel);
                if (res) setErr(res);
              } catch {
                setErr(w.generateError);
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? (
              <>
                <LoaderCircle className="animate-spin" /> {w.adding}
              </>
            ) : (
              w.addConfirm(picked.length)
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
