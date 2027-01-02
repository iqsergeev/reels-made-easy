import { CreditTopupButton } from "@/components/cabinet/CreditTopupDialog";
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, ImagePlus, Loader2, Mic, Square, Upload, X } from "lucide-react";
import { AvatarCreationButton } from "./AvatarCreationEntry";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { resolveBrowserStorageUrl } from "@/integrations/supabase/browser-url";
import { useLang } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { checkChatAttachment, fileExt, uploadChatAttachment } from "@/lib/chat-attachments";
import { uploadAudioAttachment } from "@/lib/audio-upload-client";
import {
  getAvatarCreation,
  getAvatarCreationOffer,
  startAvatarCreationFn,
} from "@/lib/avatar-creation.functions";
import {
  AVATAR_MAX_PHOTOS,
  AVATAR_VOICE_MAX_SEC,
  AVATAR_VOICE_MIN_SEC,
  avatarCreationQuote,
  isActiveAvatarCreation,
  type AvatarCreation as Creation,
  type AvatarCreationQuote,
} from "@/lib/avatar-creation";
import {
  OPEN_AVATAR_CREATION,
  isNewAccount,
  notifyAvatarCreationChanged,
} from "@/lib/avatar-creation-events";
import { updateLiveCredits } from "@/lib/oki-chat-activity";
import { requestOpenPlan } from "@/lib/plan-limit";

const btn =
  "inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-border bg-[var(--pill)] px-4 text-[13.5px] font-semibold text-foreground transition-colors hover:border-foreground/40 disabled:cursor-default disabled:opacity-50";
const primary =
  "inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground px-4 text-[13.5px] font-semibold text-background transition-opacity hover:opacity-90 disabled:cursor-default disabled:opacity-50";
const input =
  "w-full min-w-0 rounded-xl border border-border bg-background px-3 py-2.5 text-[16px] text-foreground outline-none placeholder:text-muted-foreground focus:border-foreground/40 sm:text-[14px]";

const COPY = {
  ru: {
    cta: "Создать свой аватар",
    lead: "Загрузи свои фото и запиши голос. xReels сделает фото-паспорт и короткое видео с твоим голосом и сохранит их в «Мои аватары».",
    offerTitle: "Создать свой аватар?",
    offerText: "Твоя внешность и голос будут одинаковыми во всех роликах.",
    later: "Не сейчас",
    name: "Имя аватара",
    defaultName: "Мой аватар",
    traits: "Характеристики (необязательно)",
    traitsPh: "Например, деловой стиль, спокойный характер",
    photos: "Твои фото",
    photosHint: "От 1 до 4 фото, где хорошо видно лицо. Подойдут JPG, PNG и WEBP.",
    addPhotos: "Добавить фото",
    voice: "Твой голос",
    voiceHint:
      "Запиши 5-15 секунд речи в тихом месте. Можно прочитать: «Привет! Рад тебя видеть. Сегодня расскажу кое-что интересное».",
    record: "Записать голос",
    stop: "Остановить",
    rerecord: "Записать заново",
    uploadVoice: "Загрузить запись",
    voicePreparing: "Готовлю запись...",
    micError: "Нет доступа к микрофону. Разреши его в браузере или загрузи запись.",
    uploadError: "Не удалось загрузить файл. Проверь формат и размер.",
    photoFormat: "Нужно фото в формате JPG, PNG или WEBP до 20 МБ.",
    voiceShort: "Запись слишком короткая. Нужно хотя бы 3 секунды.",
    next: "Далее",
    back: "Назад",
    confirmTitle: "Подтверди создание",
    confirmLead: "Кредиты спишутся только после подтверждения.",
    photoLine: "Фото-паспорт",
    videoLine: (s: number) => "Видео с голосом, " + s + " с",
    total: "Итого",
    balance: "На балансе",
    credits: (n: number) => n + " кр.",
    confirm: (n: number) => "Создать за " + n + " кр.",
    billing:
      "Сначала создаётся фото-паспорт, затем видео. Если шаг не получится, кредиты за него вернутся.",
    progressTitle: "Создаём аватар",
    progressLead:
      "Это займёт несколько минут. Окно можно закрыть, готовый аватар появится в «Мой контент» - «Мои аватары».",
    stepPhoto: "Фото-паспорт",
    stepVideo: "Видео с голосом",
    doneTitle: "Аватар готов",
    doneLead: "Фото-паспорт и видео сохранены в «Мой контент» - «Мои аватары».",
    failTitle: "Не удалось завершить аватар",
    failPhoto: "Фото-паспорт не создался. Кредиты за него вернулись.",
    failVideo:
      "Фото-паспорт сохранён в «Моих аватарах», но видео не создалось. Кредиты за видео не потрачены.",
    close: "Закрыть",
    again: "Попробовать снова",
    subscription: "Открыть подписку",
    removePhoto: "Убрать фото",
    sec: "с",
    errors: {
      subscription: "Создание аватара доступно с подпиской «Полный доступ».",
      unavailable: "Генерация сейчас недоступна. Попробуй чуть позже.",
      insufficient_credits: "Не хватает кредитов.",
      price_changed: "Стоимость изменилась. Проверь её и подтверди ещё раз.",
      photos: "Не удалось прочитать фото. Загрузи их заново.",
      voice: "Не удалось прочитать запись голоса. Запиши её заново.",
      voice_short: "Запись слишком короткая. Нужно хотя бы 3 секунды.",
      name: "Укажи имя аватара.",
      limit: "Достигнут предел числа аватаров.",
      in_progress: "Один аватар уже создаётся. Дождись его готовности.",
      failed: "Не удалось запустить создание. Попробуй ещё раз.",
    } as Record<string, string>,
  },
  en: {
    cta: "Create your avatar",
    lead: "Upload your photos and record your voice. xReels will make a photo passport and a short video with your voice and save them to My avatars.",
    offerTitle: "Create your own avatar?",
    offerText: "Your look and voice will stay the same in every video.",
    later: "Not now",
    name: "Avatar name",
    defaultName: "My avatar",
    traits: "Traits (optional)",
    traitsPh: "For example, business style, calm personality",
    photos: "Your photos",
    photosHint: "1 to 4 photos with your face clearly visible. JPG, PNG and WEBP work.",
    addPhotos: "Add photos",
    voice: "Your voice",
    voiceHint:
      'Record 5-15 seconds of speech in a quiet place. You can read: "Hi! Good to see you. Today I\'ll share something interesting."',
    record: "Record voice",
    stop: "Stop",
    rerecord: "Record again",
    uploadVoice: "Upload a recording",
    voicePreparing: "Preparing recording...",
    micError: "No access to the microphone. Allow it in your browser or upload a recording.",
    uploadError: "Could not upload the file. Check its format and size.",
    photoFormat: "Use a JPG, PNG or WEBP photo up to 20 MB.",
    voiceShort: "The recording is too short. At least 3 seconds are needed.",
    next: "Next",
    back: "Back",
    confirmTitle: "Confirm creation",
    confirmLead: "Credits are charged only after you confirm.",
    photoLine: "Photo passport",
    videoLine: (s: number) => "Video with voice, " + s + " s",
    total: "Total",
    balance: "Balance",
    credits: (n: number) => n + " cr.",
    confirm: (n: number) => "Create for " + n + " cr.",
    billing:
      "The photo passport is made first, then the video. If a step fails, its credits are refunded.",
    progressTitle: "Creating your avatar",
    progressLead:
      "This takes a few minutes. You can close this window; the avatar will appear in My content - My avatars.",
    stepPhoto: "Photo passport",
    stepVideo: "Video with voice",
    doneTitle: "Your avatar is ready",
    doneLead: "The photo passport and video are saved in My content - My avatars.",
    failTitle: "Could not finish the avatar",
    failPhoto: "The photo passport was not created. Its credits were refunded.",
    failVideo:
      "The photo passport is saved in My avatars, but the video was not created. No credits were spent on the video.",
    close: "Close",
    again: "Try again",
    subscription: "Open subscription",
    removePhoto: "Remove photo",
    sec: "s",
    errors: {
      subscription: "Avatar creation is available with the Full access subscription.",
      unavailable: "Generation is unavailable right now. Try again a bit later.",
      insufficient_credits: "Not enough credits.",
      price_changed: "The price has changed. Check it and confirm again.",
      photos: "Could not read the photos. Upload them again.",
      voice: "Could not read the voice recording. Record it again.",
      voice_short: "The recording is too short. At least 3 seconds are needed.",
      name: "Enter the avatar name.",
      limit: "You have reached the avatar limit.",
      in_progress: "An avatar is already being created. Wait until it is ready.",
      failed: "Could not start. Try again.",
    } as Record<string, string>,
  },
};

function useCopy() {
  const { lang } = useLang();
  const l: "ru" | "en" = lang === "en" ? "en" : "ru";
  return { c: COPY[l], lang: l };
}

function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function")
    return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return (
    h.slice(0, 8) +
    "-" +
    h.slice(8, 12) +
    "-" +
    h.slice(12, 16) +
    "-" +
    h.slice(16, 20) +
    "-" +
    h.slice(20)
  );
}

/** Приводим фото с телефона к прямой ориентации (без EXIF-поворота) до загрузки. */
async function normalizePhotoForUpload(file: File): Promise<File> {
  if (typeof window === "undefined" || typeof createImageBitmap !== "function" || typeof document === "undefined") {
    return file;
  }
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    try {
      const maxEdge = 2048;
      const scale = Math.min(1, maxEdge / Math.max(bmp.width, bmp.height));
      const w = Math.max(1, Math.round(bmp.width * scale));
      const h = Math.max(1, Math.round(bmp.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return file;
      ctx.drawImage(bmp, 0, 0, w, h);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
      if (!blob || blob.size === 0) return file;
      const base = file.name.replace(/\.[^.]+$/, "") || "photo";
      return new File([blob], base + ".jpg", { type: "image/jpeg" });
    } finally {
      bmp.close();
    }
  } catch {
    return file;
  }
}

type Photo = { path: string; url: string | null };
type Voice = { path: string; preview: string };

/** Одно окно на весь кабинет и необязательное предложение после регистрации. */
export function AvatarCreationHost() {
  const { c, lang } = useCopy();
  const [open, setOpen] = useState(false);
  const [offerKey, setOfferKey] = useState<string | null>(null);
  const [step, setStep] = useState<"form" | "confirm" | "status">("form");
  const [name, setName] = useState("");
  const [traits, setTraits] = useState("");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [voice, setVoice] = useState<Voice | null>(null);
  const [busy, setBusy] = useState<"photo" | "voice" | "start" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [quote, setQuote] = useState<AvatarCreationQuote>(() => avatarCreationQuote());
  const [balance, setBalance] = useState<number | null>(null);
  const [blocked, setBlocked] = useState<string | null>(null);
  const [creation, setCreation] = useState<Creation | null>(null);
  const [recording, setRecording] = useState<number | null>(null);
  const requestId = useRef(newId());
  const starting = useRef(false);
  const photoInput = useRef<HTMLInputElement>(null);
  const voiceInput = useRef<HTMLInputElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<number | null>(null);

  const dismissOffer = useCallback(() => {
    setOfferKey((k) => {
      if (k) {
        try {
          window.localStorage.setItem(k, "1");
        } catch {
          /* хранилище недоступно */
        }
      }
      return null;
    });
  }, []);

  const loadOffer = useCallback(async () => {
    try {
      const o = await getAvatarCreationOffer();
      setQuote(o.quote);
      setBalance(o.balance);
      setBlocked(o.blocked);
    } catch {
      /* остаётся расчёт по каталогу, сервер всё равно сверит стоимость */
    }
  }, []);

  const lastSeen = useRef<string>("");
  const refresh = useCallback(async () => {
    try {
      const { creation: next } = await getAvatarCreation();
      const key = next ? next.id + next.status : "";
      if (lastSeen.current && key !== lastSeen.current) notifyAvatarCreationChanged();
      lastSeen.current = key;
      setCreation(next);
      return next;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    const onOpen = () => {
      dismissOffer();
      setOpen(true);
      setError(null);
      setErrorCode(null);
      void loadOffer();
      void refresh().then((cur) => {
        if (cur && isActiveAvatarCreation(cur.status)) setStep("status");
      });
    };
    window.addEventListener(OPEN_AVATAR_CREATION, onOpen);
    return () => window.removeEventListener(OPEN_AVATAR_CREATION, onOpen);
  }, [dismissOffer, loadOffer, refresh]);

  useEffect(() => {
    let alive = true;
    let t: number | null = null;
    void supabase.auth.getSession().then(({ data }) => {
      const user = data.session?.user;
      if (!alive || !user) return;
      const key = "xreels:avatar-offer:" + user.id;
      let seen = true;
      try {
        seen = window.localStorage.getItem(key) === "1";
      } catch {
        seen = true;
      }
      if (!seen && isNewAccount(user.created_at)) {
        t = window.setTimeout(() => alive && setOfferKey(key), 6000);
      }
      // Продолжаем незавершённую сборку после перезагрузки страницы.
      try {
        if (window.localStorage.getItem("xreels:avatar-job:" + user.id)) void refresh();
      } catch {
        /* хранилище недоступно */
      }
    });
    return () => {
      alive = false;
      if (t !== null) window.clearTimeout(t);
    };
  }, [refresh]);

  const active = creation ? isActiveAvatarCreation(creation.status) : false;
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      const uid = data.session?.user.id;
      if (!uid || !creation) return;
      try {
        if (active) window.localStorage.setItem("xreels:avatar-job:" + uid, creation.id);
        else window.localStorage.removeItem("xreels:avatar-job:" + uid);
      } catch {
        /* хранилище недоступно */
      }
    });
  }, [active, creation]);
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => void refresh(), 8000);
    return () => window.clearInterval(id);
  }, [active, refresh]);

  const stopRecording = useCallback(() => {
    if (timer.current !== null) window.clearInterval(timer.current);
    timer.current = null;
    const r = recorder.current;
    if (r && r.state !== "inactive") r.stop();
  }, []);
  useEffect(() => () => stopRecording(), [stopRecording]);

  const sendVoice = async (file: File) => {
    setBusy("voice");
    setError(null);
    try {
      const up = await uploadAudioAttachment(file);
      const playableUrl = up.url ? resolveBrowserStorageUrl(up.url) : URL.createObjectURL(file);
      setVoice((prev) => {
        if (prev?.preview.startsWith("blob:")) URL.revokeObjectURL(prev.preview);
        return { path: up.path, preview: playableUrl };
      });
    } catch {
      setError(c.uploadError);
    } finally {
      setBusy(null);
    }
  };

  const startRecording = async () => {
    setError(null);
    if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setError(c.micError);
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError(c.micError);
      return;
    }
    const mime = ["audio/webm", "audio/mp4", "audio/ogg"].find((m) =>
      MediaRecorder.isTypeSupported?.(m),
    );
    const r = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const chunks: Blob[] = [];
    const startedAt = Date.now();
    r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    r.onstop = () => {
      stream.getTracks().forEach((tr) => tr.stop());
      recorder.current = null;
      setRecording(null);
      const secs = (Date.now() - startedAt) / 1000;
      if (secs < AVATAR_VOICE_MIN_SEC) {
        setError(c.voiceShort);
        return;
      }
      const type = (r.mimeType || mime || "audio/webm").split(";")[0]!;
      const ext = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
      void sendVoice(new File(chunks, "voice." + ext, { type }));
    };
    recorder.current = r;
    r.start();
    setRecording(0);
    timer.current = window.setInterval(() => {
      const s = Math.floor((Date.now() - startedAt) / 1000);
      setRecording(s);
      if (s >= AVATAR_VOICE_MAX_SEC) stopRecording();
    }, 250);
  };

  const addPhotos = async (list: File[]) => {
    setError(null);
    const take = list.slice(0, AVATAR_MAX_PHOTOS - photos.length);
    setBusy("photo");
    for (const file of take) {
      if (
        !["jpg", "jpeg", "png", "webp"].includes(fileExt(file.name)) ||
        checkChatAttachment("image", file)
      ) {
        setError(c.photoFormat);
        continue;
      }
      try {
        const normalized = await normalizePhotoForUpload(file);
        const up = await uploadChatAttachment(normalized);
        setPhotos((cur) => [...cur, up]);
      } catch {
        setError(c.uploadError);
      }
    }
    setBusy(null);
  };

  const start = async () => {
    if (starting.current || !voice || !photos.length) return;
    starting.current = true;
    setBusy("start");
    setError(null);
    setErrorCode(null);
    try {
      const res = await startAvatarCreationFn({
        data: {
          requestId: requestId.current,
          name: name.trim() || c.defaultName,
          traits,
          photos: photos.map((p) => p.path),
          voice: voice.path,
          confirmedCost: quote.total,
          lang,
        },
      });
      if (!res.ok) {
        // Отказ до запуска: следующая попытка - новая заявка.
        requestId.current = newId();
        setErrorCode(res.error);
        setError(c.errors[res.error] ?? c.errors["failed"]!);
        if (res.error === "price_changed" || res.error === "insufficient_credits") void loadOffer();
        return;
      }
      requestId.current = newId();
      if (typeof res.balance === "number") updateLiveCredits({ balance: res.balance });
      lastSeen.current = res.creation.id + res.creation.status;
      setCreation(res.creation);
      setStep("status");
      notifyAvatarCreationChanged();
    } catch {
      // Сеть оборвалась: тот же id заявки, повтор не спишет кредиты дважды.
      setError(c.errors["failed"]!);
    } finally {
      starting.current = false;
      setBusy(null);
    }
  };

  const reset = () => {
    setPhotos([]);
    setVoice((prev) => {
      if (prev?.preview.startsWith("blob:")) URL.revokeObjectURL(prev.preview);
      return null;
    });
    setTraits("");
    setStep("form");
    setError(null);
    setErrorCode(null);
  };

  const close = () => {
    if (busy === "start") return;
    stopRecording();
    setOpen(false);
    if (step === "status" && creation && !isActiveAvatarCreation(creation.status)) reset();
  };

  const notEnough = balance !== null && balance < quote.total;
  const photoDone = creation
    ? ["video_starting", "video", "done"].includes(creation.status) ||
      Boolean(creation.error?.startsWith("video_"))
    : false;

  return (
    <>
      {offerKey && !open && (
        <div
          role="dialog"
          aria-label={c.offerTitle}
          data-testid="avatar-offer"
          className="fixed inset-x-3 bottom-[max(5.5rem,env(safe-area-inset-bottom))] z-40 rounded-2xl border border-border bg-card p-4 shadow-xl sm:left-auto sm:right-5 sm:w-[360px] lg:bottom-5"
        >
          <button
            type="button"
            onClick={dismissOffer}
            aria-label={c.close}
            className="absolute right-2 top-2 inline-flex size-8 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
          <p className="pr-8 text-[15px] font-semibold">{c.offerTitle}</p>
          <p className="mt-1 text-[13.5px] text-muted-foreground">{c.offerText}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <AvatarCreationButton />
            <button type="button" className={btn} onClick={dismissOffer}>
              {c.later}
            </button>
          </div>
        </div>
      )}

      <Dialog open={open} onOpenChange={(o) => !o && close()}>
        <DialogContent
          className="max-h-[90dvh] w-[calc(100vw-1.5rem)] max-w-lg overflow-y-auto overflow-x-hidden rounded-2xl"
          data-testid="avatar-creation"
        >
          {step === "form" && (
            <div className="min-w-0 space-y-4">
              <div className="pr-8">
                <DialogTitle className="text-[20px]">{c.cta}</DialogTitle>
                <DialogDescription className="mt-1 text-[13.5px]">{c.lead}</DialogDescription>
              </div>
              <label className="block space-y-1.5">
                <span className="text-[13px] font-semibold">{c.name}</span>
                <input
                  className={input}
                  maxLength={80}
                  value={name}
                  placeholder={c.defaultName}
                  onChange={(e) => setName(e.target.value)}
                  data-testid="avatar-own-name"
                />
              </label>
              <div className="space-y-2">
                <p className="text-[13px] font-semibold">{c.photos}</p>
                <p className="text-[12.5px] text-muted-foreground">{c.photosHint}</p>
                <div className="flex flex-wrap gap-2">
                  {photos.map((p) => (
                    <div
                      key={p.path}
                      className="relative size-20 overflow-hidden rounded-xl bg-muted"
                    >
                      {p.url && (
                        <img
                          src={resolveBrowserStorageUrl(p.url)}
                          alt=""
                          className="size-full object-cover"
                        />
                      )}
                      <button
                        type="button"
                        aria-label={c.removePhoto}
                        onClick={() => setPhotos((cur) => cur.filter((x) => x.path !== p.path))}
                        className="absolute right-1 top-1 inline-flex size-6 cursor-pointer items-center justify-center rounded-full bg-black/70 text-white"
                      >
                        <X className="size-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                  {photos.length < AVATAR_MAX_PHOTOS && (
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => photoInput.current?.click()}
                      className="inline-flex h-20 min-w-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-border px-3 text-[12px] font-semibold hover:border-foreground/40"
                    >
                      {busy === "photo" ? (
                        <Loader2 className="size-5 animate-spin" aria-hidden="true" />
                      ) : (
                        <ImagePlus className="size-5" aria-hidden="true" />
                      )}
                      {c.addPhotos}
                    </button>
                  )}
                </div>
                <input
                  ref={photoInput}
                  type="file"
                  hidden
                  multiple
                  accept="image/jpeg,image/png,image/webp"
                  data-testid="avatar-own-photo-input"
                  onChange={(e) => {
                    const f = Array.from(e.target.files ?? []);
                    e.target.value = "";
                    void addPhotos(f);
                  }}
                />
              </div>
              <div className="space-y-2">
                <p className="text-[13px] font-semibold">{c.voice}</p>
                <p className="text-[12.5px] text-muted-foreground">{c.voiceHint}</p>
                {busy === "voice" && (
                  <div
                    data-testid="avatar-voice-preparing"
                    className="flex items-center gap-2 rounded-xl border border-border bg-muted/50 px-3 py-2 text-[13px] text-muted-foreground"
                  >
                    <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden="true" />
                    <span>{c.voicePreparing}</span>
                  </div>
                )}
                {voice && recording === null && busy !== "voice" && (
                  <audio
                    key={voice.preview}
                    controls
                    preload="metadata"
                    src={voice.preview}
                    data-testid="avatar-voice-player"
                    className="w-full"
                  />
                )}
                <div className="flex flex-wrap gap-2">
                  {recording !== null ? (
                    <button
                      type="button"
                      className={primary}
                      onClick={stopRecording}
                      data-testid="avatar-own-stop"
                    >
                      <Square className="size-3.5" aria-hidden="true" />
                      {c.stop} · {recording}/{AVATAR_VOICE_MAX_SEC} {c.sec}
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        className={btn}
                        disabled={busy !== null}
                        onClick={() => void startRecording()}
                        data-testid="avatar-own-record"
                      >
                        {busy === "voice" ? (
                          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <Mic className="size-4" aria-hidden="true" />
                        )}
                        {voice ? c.rerecord : c.record}
                      </button>
                      <button
                        type="button"
                        className={btn}
                        disabled={busy !== null}
                        onClick={() => voiceInput.current?.click()}
                      >
                        <Upload className="size-4" aria-hidden="true" />
                        {c.uploadVoice}
                      </button>
                    </>
                  )}
                </div>
                <input
                  ref={voiceInput}
                  type="file"
                  hidden
                  accept="audio/*"
                  data-testid="avatar-own-voice-input"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) void sendVoice(f);
                  }}
                />
              </div>
              <label className="block space-y-1.5">
                <span className="text-[13px] font-semibold">{c.traits}</span>
                <textarea
                  className={cn(input, "min-h-16 resize-y")}
                  maxLength={600}
                  value={traits}
                  placeholder={c.traitsPh}
                  onChange={(e) => setTraits(e.target.value)}
                />
              </label>
              {error && (
                <p className="text-[13px] font-medium" role="alert">
                  {error}
                </p>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[13px] text-muted-foreground" data-testid="avatar-own-price">
                  {c.total}: {c.credits(quote.total)}
                </span>
                <button
                  type="button"
                  className={primary}
                  data-testid="avatar-own-next"
                  disabled={!photos.length || !voice || busy !== null || recording !== null}
                  onClick={() => {
                    setError(null);
                    setErrorCode(null);
                    setStep("confirm");
                    void loadOffer();
                  }}
                >
                  {c.next}
                </button>
              </div>
            </div>
          )}

          {step === "confirm" && (
            <div className="min-w-0 space-y-4" data-testid="avatar-own-confirm-step">
              <div className="pr-8">
                <DialogTitle className="text-[20px]">{c.confirmTitle}</DialogTitle>
                <DialogDescription className="mt-1 text-[13.5px]">
                  {c.confirmLead}
                </DialogDescription>
              </div>
              <div className="space-y-2 rounded-xl border border-border p-3 text-[14px]">
                <div className="flex justify-between gap-2">
                  <span>{c.photoLine}</span>
                  <span>{c.credits(quote.photo)}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>{c.videoLine(quote.seconds)}</span>
                  <span>{c.credits(quote.video)}</span>
                </div>
                <div className="flex justify-between gap-2 border-t border-border pt-2 font-semibold">
                  <span>{c.total}</span>
                  <span>{c.credits(quote.total)}</span>
                </div>
                {balance !== null && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-muted-foreground">
                    <span>{c.balance}</span>
                    <span className="flex items-center gap-2">
                      {c.credits(balance)}
                      <CreditTopupButton primary={notEnough} className="min-h-8 px-3 py-1 text-[12px]" />
                    </span>
                  </div>
                )}
              </div>
              <p className="text-[12.5px] text-muted-foreground">{c.billing}</p>
              {(error || blocked || notEnough) && (
                <p className="text-[13px] font-medium" role="alert">
                  {error ?? c.errors[blocked ?? "insufficient_credits"]}
                </p>
              )}
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  className={btn}
                  disabled={busy === "start"}
                  onClick={() => {
                    setError(null);
                    setStep("form");
                  }}
                >
                  {c.back}
                </button>
                {blocked === "subscription" ||
                errorCode === "subscription" ||
                notEnough ||
                errorCode === "insufficient_credits" ? (
                  <button
                    type="button"
                    className={primary}
                    onClick={() => {
                      setOpen(false);
                      requestOpenPlan();
                    }}
                  >
                    {c.subscription}
                  </button>
                ) : (
                  <button
                    type="button"
                    className={primary}
                    disabled={busy === "start" || Boolean(blocked)}
                    onClick={() => void start()}
                    data-testid="avatar-own-confirm"
                  >
                    {busy === "start" && (
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    )}
                    {c.confirm(quote.total)}
                  </button>
                )}
              </div>
            </div>
          )}

          {step === "status" && creation && (
            <div className="min-w-0 space-y-4" data-testid="avatar-own-status">
              <div className="pr-8">
                <DialogTitle className="text-[20px]">
                  {creation.status === "done"
                    ? c.doneTitle
                    : creation.status === "failed"
                      ? c.failTitle
                      : c.progressTitle}
                </DialogTitle>
                <DialogDescription className="mt-1 text-[13.5px]">
                  {creation.status === "done"
                    ? c.doneLead
                    : creation.status === "failed"
                      ? photoDone
                        ? c.failVideo
                        : c.failPhoto
                      : c.progressLead}
                </DialogDescription>
              </div>
              <div className="space-y-2 text-[14px]">
                {[
                  {
                    label: c.stepPhoto,
                    done: photoDone,
                    run: creation.status === "starting" || creation.status === "photo",
                  },
                  {
                    label: c.stepVideo,
                    done: creation.status === "done",
                    run: creation.status === "video_starting" || creation.status === "video",
                  },
                ].map((s) => (
                  <div key={s.label} className="flex items-center gap-2">
                    <span className="inline-flex size-6 items-center justify-center rounded-full bg-[var(--pill)] text-foreground">
                      {s.done ? (
                        <Check className="size-3.5" aria-hidden="true" />
                      ) : s.run ? (
                        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                      ) : null}
                    </span>
                    {s.label}
                  </div>
                ))}
              </div>
              <div className="flex justify-end gap-2">
                {creation.status === "failed" && (
                  <button type="button" className={btn} onClick={reset}>
                    {c.again}
                  </button>
                )}
                <button type="button" className={primary} onClick={close}>
                  {c.close}
                </button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
