import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Coins, Download, ImagePlus, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import { useLang } from "@/lib/i18n";
import { uploadChatAttachment, storageRef } from "@/lib/chat-attachments";
import { listGeneratedContent, type GeneratedItem } from "@/lib/content.functions";
import { getMyCredits } from "@/lib/credits.functions";
import {
  EXPERT_PHOTO_MAX,
  EXPERT_SCRIPT_MAX,
  EXPERT_TOPIC_MAX,
  EXPERT_VIDEO_MODEL,
  expertDurationHint,
  expertSpeechSeconds,
  expertWordCount,
  isExpertPhotoType,
} from "@/lib/expert-video";
import { contentModel, contentUnitCost } from "@/lib/content-models";
import { createExpertVideoFn, generateExpertScriptFn, listExpertPortraitsFn } from "@/lib/expert-video.functions";
import { OKI_DEFAULT_VOICE_ID, OKI_VOICES } from "@/lib/oki-voices";

type Portrait = { id: string; ref: string; url: string | null };

const ERR: Record<string, { ru: string; en: string }> = {
  subscription: { ru: "Генерация доступна с подпиской.", en: "Generation is available with a subscription." },
  limit: { ru: "На сегодня лимит генераций исчерпан. Завтра можно снова.", en: "Today's generation limit is used up. You can continue tomorrow." },
  unavailable: { ru: "Генерация сейчас недоступна. Попробуй чуть позже.", en: "Generation is unavailable right now. Try again a bit later." },
  voice: { ru: "Не получилось озвучить сценарий. Попробуй ещё раз.", en: "Could not voice the script. Try again." },
  photo: { ru: "Добавь портрет: ровный свет, лицо прямо в камеру.", en: "Add a portrait: even light, face looking at the camera." },
  script: { ru: "Напиши сценарий подлиннее - хотя бы пару фраз.", en: "Write a longer script - at least a couple of sentences." },
  busy: { ru: "Сервис сейчас занят. Попробуй через минуту.", en: "The service is busy. Try again in a minute." },
  save: { ru: "Не получилось сохранить ролик. Попробуй ещё раз.", en: "Could not save the video. Try again." },
  later: { ru: "Этот формат открывается с подпиской.", en: "This format opens with a subscription." },
  no_credits: { ru: "Не хватает кредитов для генерации.", en: "Not enough credits for this generation." },
  topic: { ru: "Напиши тему ролика.", en: "Write the video topic." },
  failed: { ru: "Не получилось написать сценарий. Попробуй ещё раз.", en: "Could not write the script. Try again." },
};

function msg(code: string, lang: "ru" | "en") {
  return ERR[code]?.[lang] ?? ERR["unavailable"]![lang];
}

export function ExpertVideoStudio({ onCreated, preview = false }: { onCreated?: () => void; preview?: boolean }) {
  const t = useT();
  const { lang } = useLang();
  const c = t.expertVideo;
  const uiLang = lang === "en" ? "en" : "ru";
  const [photo, setPhoto] = useState<Portrait | null>(null);
  const [portraits, setPortraits] = useState<Portrait[]>([]);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [topic, setTopic] = useState(preview ? "Как выбрать первую консультацию" : "");
  const [script, setScript] = useState(
    preview
      ? "Сегодня коротко про первую консультацию. Многие приходят уже уставшими и не понимают, с чего начать. Сначала назови настоящую проблему одной фразой - без общих слов. Потом покажи простой шаг, который можно сделать уже сегодня. Если человек застрял на выборе, предложи один понятный критерий. В конце коротко повтори, зачем этот шаг нужен. Если было полезно, сохрани ролик и попробуй этот шаг уже сегодня."
      : "",
  );
  const [scriptBusy, setScriptBusy] = useState(false);
  const [voiceId, setVoiceId] = useState(OKI_DEFAULT_VOICE_ID);
  const [captions, setCaptions] = useState(true);
  const [busy, setBusy] = useState(false);
  const [credits, setCredits] = useState<number | null>(null);
  const [results, setResults] = useState<GeneratedItem[]>([]);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const words = expertWordCount(script);
  const seconds = expertSpeechSeconds(script);
  const expertCost = contentUnitCost(contentModel("kling-avatar"), { speechSeconds: seconds || undefined });
  const readyItem = results.find((r) => r.status === "ready" && r.url);
  const pending = results.some((r) => r.status === "processing" || r.status === "queued");

  const loadPortraits = async () => {
    try {
      const res = await listExpertPortraitsFn();
      if (res.ok) setPortraits(res.items);
    } catch {
      /* галерея не обязательна */
    }
  };

  const loadResults = async () => {
    try {
      const res = await listGeneratedContent();
      if (!res.ok) return;
      setResults(res.items.filter((g) => g.kind === "avatar" && g.model === EXPERT_VIDEO_MODEL && g.params["expert"] === true && !g.hidden).slice(0, 8));
    } catch {
      /* список не главное */
    }
  };

  useEffect(() => {
    if (preview) {
      setCredits(240);
      return;
    }
    void loadPortraits();
    void loadResults();
    getMyCredits()
      .then((res) => {
        if (res.ok) setCredits(res.credits.balance);
      })
      .catch(() => undefined);
  }, [preview]);

  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(() => void loadResults(), 8_000);
    return () => clearInterval(timer);
  }, [pending]);

  const pickFile = async (file: File | undefined) => {
    if (!file) return;
    if (!isExpertPhotoType(file.type) && !/\.(jpe?g|png|webp)$/i.test(file.name)) {
      toast.error(c.needPhotoType);
      return;
    }
    if (file.size > EXPERT_PHOTO_MAX) {
      toast.error(c.photoTooBig);
      return;
    }
    setPhotoBusy(true);
    try {
      const uploaded = await uploadChatAttachment(file);
      setPhoto({ id: uploaded.path, ref: storageRef(uploaded.path), url: uploaded.url ?? URL.createObjectURL(file) });
    } catch {
      toast.error(c.photoFailed);
    } finally {
      setPhotoBusy(false);
    }
  };

  const writeScript = async () => {
    if (topic.trim().length < 3) {
      toast.error(msg("topic", uiLang));
      return;
    }
    setScriptBusy(true);
    try {
      const res = await generateExpertScriptFn({ data: { topic: topic.trim(), lang: uiLang } });
      if (!res.ok) {
        toast.error(msg(res.error, uiLang));
        return;
      }
      setScript(res.script);
    } catch {
      toast.error(msg("failed", uiLang));
    } finally {
      setScriptBusy(false);
    }
  };

  const create = async () => {
    if (!photo) {
      toast.error(msg("photo", uiLang));
      return;
    }
    if (script.trim().length < 20) {
      toast.error(msg("script", uiLang));
      return;
    }
    setBusy(true);
    try {
      const res = await createExpertVideoFn({
        data: { photoRef: photo.ref, script: script.trim(), voiceId, captions },
      });
      if (!res.ok) {
        toast.error(msg(res.error, uiLang));
        return;
      }
      toast.success(c.started);
      await loadResults();
      onCreated?.();
    } catch {
      toast.error(msg("unavailable", uiLang));
    } finally {
      setBusy(false);
    }
  };

  const chip = (on: boolean) =>
    cn(
      "inline-flex h-9 shrink-0 cursor-pointer items-center rounded-full border px-3 text-[13px] font-semibold transition-colors",
      on ? "border-foreground bg-foreground text-background" : "border-border bg-background text-foreground hover:border-foreground/40",
    );

  const gallery = useMemo(() => portraits.filter((p) => p.url), [portraits]);

  return (
    <div className="min-w-0 space-y-4 overflow-x-hidden" data-testid="expert-video-studio">
      <p className="text-[14px] leading-snug text-muted-foreground">{c.lead}</p>

      <section className="min-w-0 rounded-2xl border border-border bg-card p-4 shadow-sm">
        <p className="text-[15px] font-semibold">{c.stepPhoto}</p>
        <p className="mt-1 text-[13px] leading-snug text-muted-foreground">{c.photoTips}</p>
        <div className="mt-3 grid min-w-0 grid-cols-3 gap-2 sm:grid-cols-5" data-testid="expert-photo-grid">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={photoBusy}
            className={cn(
              "flex aspect-[3/4] min-w-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-border bg-background p-1 text-center text-[12px] font-semibold hover:border-foreground/40",
              photo && !gallery.some((g) => g.id === photo.id) && "ring-2 ring-foreground",
            )}
            data-testid="expert-photo-upload"
          >
            {photo?.url && photo.id !== "picked" ? (
              <img src={photo.url} alt="" className="size-full rounded-lg object-cover" />
            ) : photoBusy ? (
              <Loader2 className="size-5 animate-spin" />
            ) : (
              <>
                <ImagePlus className="size-5" aria-hidden="true" />
                {c.uploadPhoto}
              </>
            )}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              void pickFile(f);
            }}
          />
          {gallery.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setPhoto(item)}
              className={cn("relative aspect-[3/4] min-w-0 cursor-pointer overflow-hidden rounded-xl border border-border", photo?.id === item.id && "ring-2 ring-foreground")}
            >
              {item.url ? <img src={item.url} alt="" className="size-full object-cover" /> : null}
              {photo?.id === item.id && (
                <span className="absolute right-1 top-1 flex size-5 items-center justify-center rounded-full bg-foreground text-background">
                  <Check className="size-3.5" />
                </span>
              )}
            </button>
          ))}
        </div>
      </section>

      <section className="min-w-0 rounded-2xl border border-border bg-card p-4 shadow-sm">
        <label htmlFor="expert-topic" className="text-[15px] font-semibold">
          {c.stepScript}
        </label>
        <div className="mt-2 flex min-w-0 flex-col gap-2 sm:flex-row">
          <input
            id="expert-topic"
            value={topic}
            onChange={(e) => setTopic(e.target.value.slice(0, EXPERT_TOPIC_MAX))}
            placeholder={c.topicPlaceholder}
            className="box-border block h-11 min-h-11 w-full min-w-0 max-w-full flex-none rounded-xl border border-input bg-background px-4 py-2 text-[16px] leading-6 text-foreground sm:flex-1"
            data-testid="expert-topic"
          />
          <button
            type="button"
            onClick={() => void writeScript()}
            disabled={scriptBusy}
            className="inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl border border-border bg-[var(--pill)] px-4 text-[13px] font-semibold text-foreground hover:border-foreground/40 disabled:opacity-50"
            data-testid="expert-write-script"
          >
            {scriptBusy && <Loader2 className="size-4 animate-spin" />}
            {c.writeScript}
          </button>
        </div>
        <textarea
          id="expert-script"
          value={script}
          onChange={(e) => setScript(e.target.value.slice(0, EXPERT_SCRIPT_MAX))}
          rows={6}
          placeholder={c.scriptPlaceholder}
          className="mt-3 box-border block min-h-32 w-full min-w-0 max-w-full shrink-0 resize-y rounded-xl border border-input bg-background px-4 py-3 text-[16px] leading-snug text-foreground"
          data-testid="expert-script"
        />
        <p className="mt-1 flex min-w-0 flex-wrap justify-between gap-2 text-[12px] text-muted-foreground" data-testid="expert-script-meta">
          <span>
            {c.words(words)} · {expertDurationHint(seconds, uiLang)}
          </span>
          <span>
            {script.length} / {EXPERT_SCRIPT_MAX}
          </span>
        </p>
      </section>

      <section className="min-w-0 space-y-3 rounded-2xl border border-border bg-card p-4 shadow-sm">
        <p className="text-[15px] font-semibold">{c.stepVoice}</p>
        <div className="flex min-w-0 flex-wrap gap-1.5" data-testid="expert-voices">
          {OKI_VOICES.map((voice) => (
            <button key={voice.id} type="button" className={chip(voiceId === voice.id)} onClick={() => setVoiceId(voice.id)} data-testid={"expert-voice-" + voice.id}>
              {voice.name[uiLang]}
            </button>
          ))}
        </div>
        <div className="flex min-w-0 flex-wrap gap-1.5">
          <button type="button" className={chip(captions)} onClick={() => setCaptions(true)} data-testid="expert-captions-on">
            {c.captionsOn}
          </button>
          <button type="button" className={chip(!captions)} onClick={() => setCaptions(false)}>
            {c.captionsOff}
          </button>
          <span className={chip(true)} data-testid="expert-aspect">
            9:16
          </span>
        </div>
        <button
          type="button"
          onClick={() => void create()}
          disabled={busy}
          className="inline-flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-peach px-4 text-[15px] font-semibold text-peach-foreground disabled:opacity-50"
          data-testid="expert-create"
        >
          {busy && <Loader2 className="size-4 animate-spin" />}
          {c.create}
          <span className="inline-flex items-center gap-1 text-[13px] font-semibold opacity-80">
            <Coins className="size-3.5" aria-hidden="true" />
            {expertCost}
          </span>
        </button>
        <p className="text-[12px] text-muted-foreground">
          {credits == null ? c.costHint(expertCost) : c.costWithBalance(expertCost, credits)}
        </p>
        {(busy || pending) && (
          <p className="flex items-center gap-2 text-[13px] text-muted-foreground" data-testid="expert-progress">
            <Loader2 className="size-4 animate-spin" />
            {c.progress}
          </p>
        )}
      </section>

      {readyItem?.url && (
        <section className="min-w-0 rounded-2xl border border-border bg-card p-4 shadow-sm" data-testid="expert-preview">
          <p className="text-[15px] font-semibold">{c.ready}</p>
          <video src={readyItem.url} controls playsInline preload="metadata" className="mt-3 mx-auto aspect-[9/16] w-full max-w-[280px] rounded-xl bg-background object-cover" />
          <div className="mt-3 flex min-w-0 flex-wrap gap-2">
            <a
              href={readyItem.url}
              download
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border border-border px-4 text-[13px] font-semibold hover:border-foreground/40"
            >
              <Download className="size-4" />
              {t.myContent.download}
            </a>
            <button
              type="button"
              onClick={() => onCreated?.()}
              className="inline-flex h-10 cursor-pointer items-center rounded-full bg-peach px-4 text-[13px] font-semibold text-peach-foreground"
            >
              {c.openContent}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
