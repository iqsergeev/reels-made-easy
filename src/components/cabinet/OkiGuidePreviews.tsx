import { useCallback, useEffect, useState } from "react";
import { Copy, Download, LoaderCircle } from "lucide-react";
import { listOverlays } from "@/lib/overlays.functions";
import { getOkiGuideContent } from "@/lib/oki-guide-content.functions";
import type { GuideContentView } from "@/lib/oki-guide-content";

type Backing = { id: string; fileName: string; videoUrl: string | null; previewUrl: string | null; duration: number | null; createdAt: string };

function VideoPlayer({ src, poster, name }: { src: string | null; poster?: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (!src) {
    return <div className="flex aspect-[9/16] items-center justify-center rounded-xl border border-border p-3 text-center text-[12px] text-muted-foreground">Видео ещё готовится</div>;
  }
  if (failed) {
    return <div className="flex aspect-[9/16] items-center justify-center rounded-xl border border-border p-3 text-center text-[12px] text-muted-foreground">Этот браузер не воспроизводит «{name}». Открой видео в другом браузере.</div>;
  }
  return (
    <video
      src={src}
      poster={poster ?? undefined}
      controls
      playsInline
      preload="metadata"
      aria-label={name}
      onError={() => setFailed(true)}
      className="aspect-[9/16] w-full rounded-xl bg-background object-contain"
    />
  );
}

export function GuideBackingsPreview({ refreshKey = 0 }: { refreshKey?: number }) {
  const [items, setItems] = useState<Backing[] | null>(null);
  const [error, setError] = useState(false);
  const [limit, setLimit] = useState(6);

  const load = useCallback(async () => {
    try {
      const res = await listOverlays();
      if (!res.ok) throw new Error("load");
      setItems(res.items);
      setError(false);
    } catch {
      setError(true);
    }
  }, []);

  useEffect(() => { void load(); }, [load, refreshKey]);

  const waiting = items !== null && (items.length === 0 || items.slice(0, limit).some((i) => !i.videoUrl));
  useEffect(() => {
    if (!waiting) return;
    let n = 0;
    const timer = window.setInterval(() => {
      n += 1;
      if (n > 12) window.clearInterval(timer);
      else void load();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [waiting, load]);

  return (
    <div data-testid="guide-backings-preview" className="mt-2.5 w-full min-w-0 max-w-full rounded-2xl border border-border bg-card p-3.5 text-foreground">
      <div className="text-[13.5px] font-semibold">Твои подложки{items ? " · " + String(items.length) : ""}</div>
      {error ? (
        <div className="mt-2 text-[13px] text-muted-foreground">
          Не удалось показать подложки. Они сохранены - попробуй открыть их ещё раз.
          <button type="button" onClick={() => void load()} className="ml-2 underline">Повторить</button>
        </div>
      ) : items === null ? (
        <p className="mt-2 flex items-center gap-2 text-[13px] text-muted-foreground"><LoaderCircle className="size-4 animate-spin" />Загружаю подложки...</p>
      ) : items.length === 0 ? (
        <p className="mt-2 flex items-center gap-2 text-[13px] text-muted-foreground"><LoaderCircle className="size-4 animate-spin" />Подложки ещё обрабатываются или уже удалены. Готовые видео появятся здесь.</p>
      ) : (
        <>
          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {items.slice(0, limit).map((item) => (
              <div key={item.id} className="min-w-0">
                <VideoPlayer src={item.videoUrl} poster={item.previewUrl} name={item.fileName} />
                <div className="mt-1 truncate text-[12px] text-muted-foreground" title={item.fileName}>
                  {item.fileName}{item.duration ? " · " + String(Math.round(item.duration * 10) / 10) + " сек" : ""}
                </div>
              </div>
            ))}
          </div>
          {items.length > limit ? (
            <button type="button" onClick={() => setLimit((n) => n + 6)} className="mt-3 rounded-xl border border-border px-3 py-2 text-[12.5px]">Показать ещё</button>
          ) : null}
        </>
      )}
    </div>
  );
}

function stamp(iso: string | null): string {
  if (!iso) return "Без даты";
  const d = new Date(iso);
  const day = new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Moscow", weekday: "short", day: "numeric", month: "long" }).format(d);
  const time = new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Moscow", hour: "2-digit", minute: "2-digit" }).format(d);
  return day + ", " + time + " МСК";
}

export function GuideContentPreview({ mode, slots }: { mode: "plan" | "manual"; slots?: string[] | undefined }) {
  const [data, setData] = useState<GuideContentView | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [copied, setCopied] = useState<string | null>(null);
  const [copyError, setCopyError] = useState(false);
  const key = (slots ?? []).join(",");

  const load = useCallback(async () => {
    setState("loading");
    try {
      const valid = key ? key.split(",").filter((s) => /^\d{2}:\d{2}$/.test(s)) : [];
      const res = await getOkiGuideContent({ data: valid.length ? { slots: valid } : {} });
      if (!res.ok) throw new Error("load");
      setData(res);
      setState("ready");
    } catch {
      setState("error");
    }
  }, [key]);

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 250);
    return () => window.clearTimeout(t);
  }, [load]);

  const copy = async (id: string, caption: string) => {
    setCopyError(false);
    try {
      await navigator.clipboard.writeText(caption);
      setCopied(id);
    } catch {
      setCopyError(true);
    }
  };

  return (
    <div data-testid={mode === "plan" ? "guide-plan-preview" : "guide-manual-content"} className={mode === "manual" ? "mt-2.5 w-full min-w-0 max-w-full rounded-2xl border border-border bg-card p-3.5 text-foreground" : "mt-3 w-full min-w-0"}>
      <div className="text-[13.5px] font-semibold">{mode === "plan" ? "Предварительный медиаплан" : "Готовый контент для самостоятельной публикации"}</div>
      {state === "error" ? (
        <p className="mt-2 text-[13px] text-muted-foreground">
          Не удалось загрузить контент.
          <button type="button" onClick={() => void load()} className="ml-2 underline">Повторить</button>
        </p>
      ) : !data || state === "loading" ? (
        <p className="mt-2 flex items-center gap-2 text-[13px] text-muted-foreground"><LoaderCircle className="size-4 animate-spin" />Загружаю контент...</p>
      ) : mode === "plan" ? (
        data.plan.length ? (
          <ol className="mt-2 flex flex-col gap-2">
            {data.plan.map((item, i) => (
              <li key={item.kind + item.id + String(i)} className="flex min-w-0 gap-3 rounded-xl border border-border bg-background p-2.5">
                {item.videoUrl ? (
                  item.mediaType === "image"
                    ? <img src={item.videoUrl} alt={item.title} className="h-24 w-16 shrink-0 rounded-lg object-cover" />
                    : <video src={item.videoUrl} controls playsInline preload="metadata" aria-label={item.title} className="h-28 w-16 shrink-0 rounded-lg bg-background object-contain" />
                ) : null}
                <div className="min-w-0 flex-1 text-[12.5px]">
                  <div className="font-semibold">{stamp(item.scheduledFor)}</div>
                  <div className="mt-1 break-words text-foreground">{item.title}</div>
                  {item.caption && item.caption !== item.title ? <div className="mt-1 line-clamp-2 break-words text-muted-foreground">{item.caption}</div> : null}
                  <div className="mt-1 text-[11.5px] text-muted-foreground">
                    {item.scheduled ? "Уже в медиаплане" : item.kind === "backing" ? "Предложение: ролик ещё будет собран из этой подложки" : "Предложение - до сохранения не запланировано"}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-2 text-[13px] text-muted-foreground">
            {data.processing > 0 ? "Ролики ещё собираются. Обнови список через несколько минут." : "Пока нет роликов и подложек для плана. Можешь опубликовать контент сам, когда он будет готов."}
            <button type="button" onClick={() => void load()} className="ml-2 underline">Обновить</button>
          </p>
        )
      ) : data.ready.length ? (
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {data.ready.map((item) => (
            <div key={item.kind + item.id} className="min-w-0 rounded-xl border border-border bg-background p-2.5">
              {item.mediaType === "image" && item.videoUrl
                ? <img src={item.videoUrl} alt={item.title} className="max-h-80 w-full rounded-xl object-contain" />
                : <VideoPlayer src={item.videoUrl} name={item.title} />}
              <div className="mt-2 break-words text-[13px] font-semibold">{item.title}</div>
              {item.caption ? <p className="mt-1 whitespace-pre-wrap break-words text-[12.5px] text-muted-foreground">{item.caption}</p> : <p className="mt-1 text-[12.5px] text-muted-foreground">Подписи к этому файлу пока нет.</p>}
              <div className="mt-2 flex flex-wrap gap-2">
                {item.downloadUrl ? (
                  <a href={item.downloadUrl} download className="inline-flex items-center gap-1.5 rounded-xl bg-foreground px-3 py-2 text-[12.5px] font-semibold text-background">
                    <Download className="size-3.5" />Скачать
                  </a>
                ) : null}
                {item.caption ? (
                  <button type="button" onClick={() => void copy(item.id, item.caption)} className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-[12.5px]">
                    <Copy className="size-3.5" />{copied === item.id ? "Подпись скопирована" : "Скопировать подпись"}
                  </button>
                ) : null}
              </div>
            </div>
          ))}
          {copyError ? <p className="text-[12.5px] text-muted-foreground">Не удалось скопировать. Выдели подпись и скопируй её вручную.</p> : null}
        </div>
      ) : (
        <p className="mt-2 text-[13px] text-muted-foreground">
          {data.processing > 0 ? "Ролики ещё собираются. Когда будут готовы, их можно будет скачать здесь." : "Готовых роликов пока нет. Создай первый ролик здесь, в чате, и скачай его для самостоятельной публикации."}
          <button type="button" onClick={() => void load()} className="ml-2 underline">Обновить</button>
        </p>
      )}
    </div>
  );
}
