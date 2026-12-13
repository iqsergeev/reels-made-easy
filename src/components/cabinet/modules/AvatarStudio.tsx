import { AudioLines, Check, Download, ImagePlus, Loader2, Lock, UserRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  AVATAR_ASPECTS,
  AVATAR_MODEL_ID,
  AVATAR_PHOTO_TYPES,
  AVATAR_QUALITIES,
  AVATAR_SCRIPT_MAX,
  AVATAR_UPLOAD_MAX,
  estimateSpeechSeconds,
  type AvatarAspect,
  type AvatarQuality,
} from "@/lib/avatar-video";
import { createAvatarVideoFn, listHeygenAvatarsFn, uploadAvatarFileFn, type AvatarCreateError } from "@/lib/modules.functions";
import { listGeneratedContent, type GeneratedItem } from "@/lib/content.functions";
import { VoicePicker, type PickedVoice } from "./VoicePicker";

type Source = { kind: "avatar" | "photo"; id: string; name: string; image: string | null };
type AvatarRow = { id: string; name: string; image: string | null };

const ERR: Record<AvatarCreateError, string> = {
  subscription: "Генерация доступна с подпиской.",
  limit: "На сегодня лимит генераций исчерпан. Завтра можно снова.",
  not_connected: "Подключи HeyGen, чтобы создавать видео.",
  eleven_not_connected: "Подключи ElevenLabs или выбери другой голос.",
  auth: "HeyGen не принял ключ. Проверь подключение.",
  eleven_auth: "ElevenLabs не принял ключ. Проверь подключение.",
  credits: "На аккаунте HeyGen не хватает кредитов.",
  eleven_credits: "На аккаунте ElevenLabs не хватает символов для озвучки.",
  busy: "Сервис сейчас занят. Попробуй через минуту.",
  provider: "Не получилось запустить генерацию. Попробуй ещё раз.",
  save: "Не получилось сохранить генерацию. Попробуй ещё раз.",
};

function fileToBase64(f: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(new Error("read"));
    r.readAsDataURL(f);
  });
}

function ratio(a: string | null) {
  const m = /^(\d+):(\d+)$/.exec(a ?? "");
  return m ? m[1] + " / " + m[2] : "9 / 16";
}

/** «Видео с аватаром» внутри модуля HeyGen: аватар, текст, голос, формат, качество, субтитры, запуск и результаты. */
export function AvatarStudio({ canGenerate, elevenConnected, onConnectEleven }: { canGenerate: boolean; elevenConnected: boolean; onConnectEleven: () => void }) {
  const [own, setOwn] = useState(false);
  const [avatars, setAvatars] = useState<AvatarRow[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loadingAv, setLoadingAv] = useState(false);
  const [avError, setAvError] = useState<string | null>(null);
  const [source, setSource] = useState<Source | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [script, setScript] = useState("");
  const [voice, setVoice] = useState<PickedVoice | null>(null);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [aspect, setAspect] = useState<AvatarAspect>("9:16");
  const [quality, setQuality] = useState<AvatarQuality>("1080p");
  const [captions, setCaptions] = useState(false);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<GeneratedItem[]>([]);
  const photoRef = useRef<HTMLInputElement | null>(null);

  const loadAvatars = async (more = false) => {
    setLoadingAv(true);
    setAvError(null);
    try {
      const res = await listHeygenAvatarsFn({ data: { own, token: more ? next : null } });
      if (!res.ok) {
        setAvError(res.error === "auth" ? "HeyGen не принял ключ. Проверь подключение." : "Не получилось загрузить аватары. Попробуй ещё раз.");
        if (!more) setAvatars([]);
      } else {
        setAvatars(more ? [...avatars, ...res.items] : res.items);
        setNext(res.next);
      }
    } catch {
      setAvError("Не получилось загрузить аватары. Попробуй ещё раз.");
    } finally {
      setLoadingAv(false);
    }
  };

  const loadResults = async () => {
    try {
      const res = await listGeneratedContent();
      setResults(res.items.filter((g) => g.kind === "avatar" && g.model === AVATAR_MODEL_ID && !g.hidden).slice(0, 12));
    } catch {
      /* список результатов не главное */
    }
  };

  useEffect(() => {
    void loadAvatars(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [own]);

  useEffect(() => {
    void loadResults();
  }, []);

  const pending = results.some((r) => r.status === "processing" || r.status === "queued");
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(() => void loadResults(), 15_000);
    return () => clearInterval(t);
  }, [pending]);

  const uploadPhoto = async (f: File) => {
    if (!(AVATAR_PHOTO_TYPES as readonly string[]).includes(f.type)) {
      toast.error("Нужно фото в jpg или png.");
      return;
    }
    if (f.size > AVATAR_UPLOAD_MAX) {
      toast.error("Фото больше 10 МБ.");
      return;
    }
    setPhotoBusy(true);
    try {
      const data = await fileToBase64(f);
      const res = await uploadAvatarFileFn({ data: { purpose: "photo", mime: f.type, name: f.name, data } });
      if (!res.ok) {
        toast.error("Не получилось загрузить фото. Попробуй ещё раз.");
        return;
      }
      setSource({ kind: "photo", id: res.assetId, name: "Моё фото", image: URL.createObjectURL(f) });
    } finally {
      setPhotoBusy(false);
    }
  };

  const uploadAudio = async (f: File): Promise<boolean> => {
    if (f.size > AVATAR_UPLOAD_MAX) {
      toast.error("Файл больше 10 МБ.");
      return false;
    }
    const mime = f.type || (f.name.endsWith(".m4a") ? "audio/mp4" : f.name.endsWith(".wav") ? "audio/wav" : "audio/mpeg");
    const data = await fileToBase64(f);
    const res = await uploadAvatarFileFn({ data: { purpose: "audio", mime, name: f.name, data } });
    if (!res.ok) {
      toast.error(res.error === "type" ? "Нужен mp3, wav или m4a." : "Не получилось загрузить запись. Попробуй ещё раз.");
      return false;
    }
    setVoice({ kind: "audio", id: res.assetId, name: f.name });
    return true;
  };

  const seconds = estimateSpeechSeconds(script);
  const ready = Boolean(source && voice && (voice.kind === "audio" || script.trim()));

  const generate = async () => {
    if (!source || !voice || busy) return;
    setBusy(true);
    try {
      const res = await createAvatarVideoFn({
        data: {
          source: { kind: source.kind, id: source.id, name: source.name },
          script: script.trim() || voice.name,
          voice: { kind: voice.kind, id: voice.id, professional: voice.professional, name: voice.name },
          aspect,
          quality,
          captions,
        },
      });
      if (!res.ok) {
        toast.error(ERR[res.error]);
        return;
      }
      toast.success("Видео создаётся. Оно появится ниже и в «Моём контенте».");
      await loadResults();
    } catch {
      toast.error(ERR.provider);
    } finally {
      setBusy(false);
    }
  };

  const chip = (on: boolean) =>
    cn("inline-flex h-9 shrink-0 items-center rounded-full border px-3 text-[13px] font-medium", on ? "border-foreground bg-foreground text-background" : "border-border");

  return (
    <div className="min-w-0 space-y-4" data-testid="avatar-studio">
      <section className="min-w-0 rounded-2xl border border-border bg-card p-4 dark:bg-muted">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <p className="mr-auto text-[15px] font-semibold">1. Аватар</p>
          <button type="button" className={chip(!own)} onClick={() => setOwn(false)}>Библиотека</button>
          <button type="button" className={chip(own)} onClick={() => setOwn(true)}>Мои аватары</button>
        </div>
        <div className="mt-3 grid min-w-0 grid-cols-3 gap-2 sm:grid-cols-5" data-testid="avatar-grid">
          <button
            type="button"
            onClick={() => photoRef.current?.click()}
            disabled={photoBusy}
            className={cn("flex aspect-[3/4] min-w-0 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-border p-1 text-center text-[12px]", source?.kind === "photo" && "ring-2 ring-foreground")}
            data-testid="avatar-photo-upload"
          >
            {source?.kind === "photo" && source.image ? (
              <img src={source.image} alt="" className="size-full rounded-lg object-cover" />
            ) : photoBusy ? (
              <Loader2 className="size-5 animate-spin" />
            ) : (
              <>
                <ImagePlus className="size-5" aria-hidden="true" />
                Своё фото
              </>
            )}
          </button>
          <input
            ref={photoRef}
            type="file"
            accept="image/jpeg,image/png"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void uploadPhoto(f);
            }}
          />
          {avatars.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => setSource({ kind: "avatar", id: a.id, name: a.name, image: a.image })}
              className={cn("relative aspect-[3/4] min-w-0 overflow-hidden rounded-xl border border-border", source?.id === a.id && "ring-2 ring-foreground")}
              title={a.name}
            >
              {a.image ? <img src={a.image} alt={a.name} loading="lazy" className="size-full object-cover" /> : <UserRound className="m-auto size-6" />}
              {source?.id === a.id && (
                <span className="absolute right-1 top-1 flex size-5 items-center justify-center rounded-full bg-foreground text-background">
                  <Check className="size-3.5" />
                </span>
              )}
              <span className="absolute inset-x-0 bottom-0 truncate bg-black/55 px-1 py-0.5 text-[11px] text-white">{a.name}</span>
            </button>
          ))}
        </div>
        {loadingAv && <Loader2 className="mx-auto mt-3 size-5 animate-spin text-muted-foreground" />}
        {avError && <p className="mt-2 text-[13px] text-destructive">{avError}</p>}
        {!loadingAv && !avError && !avatars.length && (
          <p className="mt-2 text-[13px] text-muted-foreground">{own ? "Своих аватаров в HeyGen пока нет - загрузи фото или выбери из библиотеки." : "Аватаров не нашлось."}</p>
        )}
        {next && !loadingAv && (
          <button type="button" onClick={() => void loadAvatars(true)} className="mx-auto mt-3 block h-9 rounded-xl border border-border px-4 text-[13px]">
            Показать ещё
          </button>
        )}
        <p className="mt-2 text-[12px] leading-snug text-muted-foreground">Лучше всего - портрет по грудь, взгляд в камеру, лицо хорошо освещено.</p>
      </section>

      <section className="min-w-0 rounded-2xl border border-border bg-card p-4 dark:bg-muted">
        <label htmlFor="avatar-script" className="text-[15px] font-semibold">2. Текст</label>
        <textarea
          id="avatar-script"
          value={script}
          onChange={(e) => setScript(e.target.value.slice(0, AVATAR_SCRIPT_MAX))}
          rows={5}
          placeholder="Что скажет аватар - слово в слово"
          className="mt-2 w-full min-w-0 resize-y rounded-xl border border-input bg-background p-3 text-[16px] leading-snug md:text-[14px]"
          data-testid="avatar-script"
        />
        <p className="mt-1 text-right text-[12px] text-muted-foreground">{script.length} / {AVATAR_SCRIPT_MAX}</p>
        <button
          type="button"
          onClick={() => setVoiceOpen(true)}
          className="mt-2 flex w-full min-w-0 items-center gap-3 rounded-xl border border-border bg-background p-3 text-left"
          data-testid="avatar-voice-tile"
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border"><AudioLines className="size-4" /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[12px] text-muted-foreground">Голос</span>
            <span className="block truncate text-[14px] font-medium">{voice ? voice.name : "Выбрать голос или загрузить запись"}</span>
          </span>
        </button>
      </section>

      <section className="min-w-0 space-y-3 rounded-2xl border border-border bg-card p-4 dark:bg-muted">
        <p className="text-[15px] font-semibold">3. Видео</p>
        <div className="flex min-w-0 flex-wrap gap-1.5" aria-label="Формат">
          {AVATAR_ASPECTS.map((a) => (
            <button key={a} type="button" className={chip(aspect === a)} onClick={() => setAspect(a)} data-testid={"avatar-aspect-" + a}>{a}</button>
          ))}
        </div>
        <div className="flex min-w-0 flex-wrap gap-1.5" aria-label="Качество">
          {AVATAR_QUALITIES.map((q) => (
            <button key={q} type="button" className={chip(quality === q)} onClick={() => setQuality(q)}>{q}</button>
          ))}
        </div>
        <div className="flex min-w-0 flex-wrap gap-1.5" aria-label="Субтитры">
          <button type="button" className={chip(!captions)} onClick={() => setCaptions(false)}>Без субтитров</button>
          <button type="button" className={chip(captions)} onClick={() => setCaptions(true)}>Субтитры: авто</button>
        </div>
        <p className="text-[13px] text-muted-foreground" data-testid="avatar-duration">
          {voice?.kind === "audio" ? "Длина - как у загруженной записи" : seconds ? "≈ " + seconds + " сек" : "Длина зависит от текста"} · оплата по твоему тарифу HeyGen, кредиты xReels не тратятся
        </p>
        {canGenerate ? (
          <button
            type="button"
            onClick={generate}
            disabled={!ready || busy}
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-[15px] font-semibold text-primary-foreground disabled:opacity-50"
            data-testid="avatar-generate"
          >
            {busy && <Loader2 className="size-4 animate-spin" />}
            Создать видео
          </button>
        ) : (
          <div className="rounded-xl border border-border bg-background p-3" data-testid="avatar-locked">
            <p className="flex items-center gap-2 text-[14px] font-medium"><Lock className="size-4" /> Создание видео - с подпиской</p>
            <button
              type="button"
              onClick={() => window.location.assign(window.location.pathname + "?section=billing")}
              className="mt-2 inline-flex h-10 w-full items-center justify-center rounded-xl bg-primary px-4 text-[14px] font-semibold text-primary-foreground"
            >
              Оформить подписку
            </button>
          </div>
        )}
      </section>

      {results.length > 0 && (
        <section className="min-w-0 rounded-2xl border border-border bg-card p-4 dark:bg-muted" data-testid="avatar-results">
          <p className="text-[15px] font-semibold">Твои видео</p>
          <div className="mt-3 grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-4">
            {results.map((r) => (
              <div key={r.id} className="min-w-0">
                <div className="relative overflow-hidden rounded-xl border border-border bg-background" style={{ aspectRatio: ratio(r.aspect) }}>
                  {r.url ? (
                    <video src={r.url} controls playsInline preload="metadata" className="size-full object-cover" />
                  ) : (
                    <div className="flex size-full flex-col items-center justify-center gap-1 p-2 text-center text-[12px] text-muted-foreground">
                      {r.status === "failed" ? "Не получилось" : (<><Loader2 className="size-5 animate-spin" />Создаётся</>)}
                    </div>
                  )}
                </div>
                {r.url && (
                  <a href={r.url} download target="_blank" rel="noreferrer" className="mt-1 inline-flex h-8 items-center gap-1 text-[12px] font-medium">
                    <Download className="size-3.5" /> Скачать
                  </a>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      <VoicePicker
        open={voiceOpen}
        onOpenChange={setVoiceOpen}
        elevenConnected={elevenConnected}
        onConnectEleven={() => {
          setVoiceOpen(false);
          onConnectEleven();
        }}
        onPick={setVoice}
        onUpload={uploadAudio}
        selected={voice?.id ?? null}
      />
    </div>
  );
}
