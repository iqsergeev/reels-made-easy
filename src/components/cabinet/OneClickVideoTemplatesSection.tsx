import { useCallback, useEffect, useRef, useState } from "react";
import { Download, Film, Loader2, Sparkles, Upload } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { updateLiveCredits } from "@/lib/oki-chat-activity";
import {
  VIDEO_TEMPLATE_CATALOG,
  type VideoTemplateCatalogEntry,
} from "@/lib/video-templates/catalog";

interface RenderHistoryItem {
  id: string;
  template_id: string;
  template_name: string;
  status: "queued" | "processing" | "ready" | "failed";
  script_text: string;
  duration_sec: number | null;
  credits_charged: number;
  credits_refunded: boolean;
  error: string | null;
  download_url: string | null;
  created_at: string;
}

interface OneClickVideoTemplatesSectionProps {
  lang: "ru" | "en";
}

export function OneClickVideoTemplatesSection({ lang }: OneClickVideoTemplatesSectionProps) {
  const en = lang === "en";
  const [selectedId, setSelectedId] = useState<string>(VIDEO_TEMPLATE_CATALOG[0]!.id);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [scriptText, setScriptText] = useState("");
  const [slotInputs, setSlotInputs] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [renders, setRenders] = useState<RenderHistoryItem[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const selected: VideoTemplateCatalogEntry =
    VIDEO_TEMPLATE_CATALOG.find((t) => t.id === selectedId) ?? VIDEO_TEMPLATE_CATALOG[0]!;

  const fetchRenders = useCallback(async () => {
    try {
      const res = await fetch("/api/video-templates/renders", { credentials: "include" });
      if (!res.ok) return;
      const data = (await res.json()) as { ok?: boolean; items?: RenderHistoryItem[] };
      if (data.ok && Array.isArray(data.items)) {
        setRenders(data.items);
      }
    } catch {
      // silent retry on next poll
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    void fetchRenders();
  }, [fetchRenders]);

  const hasActive = renders.some((r) => r.status === "queued" || r.status === "processing");
  useEffect(() => {
    if (!hasActive) return;
    const timer = window.setInterval(() => {
      void fetchRenders();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [hasActive, fetchRenders]);

  const handleSubmit = async () => {
    if (!videoFile) {
      toast.error(en ? "Upload your source video first" : "Сначала загрузи исходное видео");
      return;
    }
    const cleanScript = scriptText.trim();
    if (!cleanScript) {
      toast.error(en ? "Enter the script text for captions" : "Введи текст ролика для субтитров");
      return;
    }

    setSubmitting(true);
    try {
      const upRes = await fetch("/api/video-templates/upload-url", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileName: videoFile.name, kind: "video" }),
      });
      const upData = (await upRes.json()) as { ok?: boolean; objectPath?: string; uploadUrl?: string; error?: string };
      if (!upRes.ok || !upData.ok || !upData.uploadUrl || !upData.objectPath) {
        throw new Error(upData.error || (en ? "Could not prepare upload" : "Не получилось подготовить загрузку видео"));
      }

      const putRes = await fetch(upData.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": videoFile.type || "video/mp4" },
        body: videoFile,
      });
      if (!putRes.ok) {
        throw new Error(en ? "Video upload failed" : "Не получилось загрузить видео");
      }

      const slotValues: Record<string, string> = {};
      for (const field of selected.slotFields) {
        const val = (slotInputs[field.key] ?? "").trim();
        slotValues[field.key] = val || field.defaultValue[lang];
      }

      const enqRes = await fetch("/api/video-templates/renders", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          template_id: selected.id,
          source_video_path: upData.objectPath,
          script_text: cleanScript,
          language: lang,
          slot_values: slotValues,
        }),
      });
      const enqData = (await enqRes.json()) as {
        ok?: boolean;
        error?: string;
        creditsBalance?: number;
      };

      if (!enqRes.ok || !enqData.ok) {
        if (enqData.error === "insufficient_credits") {
          toast.error(
            en
              ? `Not enough credits (needs ${selected.credits})`
              : `Не хватает кредитов - нужно ${selected.credits}`,
          );
          return;
        }
        throw new Error(enqData.error || (en ? "Could not start render" : "Не получилось запустить сборку"));
      }

      if (typeof enqData.creditsBalance === "number") {
        updateLiveCredits({ balance: enqData.creditsBalance });
      }
      toast.success(
        en
          ? "Added to render queue - your video will appear below"
          : "Ролик поставлен в очередь - готовый файл появится ниже",
      );
      setVideoFile(null);
      setScriptText("");
      setSlotInputs({});
      if (fileInputRef.current) fileInputRef.current.value = "";
      await fetchRenders();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : en ? "Render failed" : "Ошибка запуска сборки");
    } finally {
      setSubmitting(false);
    }
  };

  const statusLabel = (item: RenderHistoryItem) => {
    if (item.status === "queued") return en ? "In queue" : "В очереди";
    if (item.status === "processing") return en ? "Rendering..." : "Собирается...";
    if (item.status === "ready") return en ? "Ready" : "Готово";
    return item.credits_refunded
      ? en
        ? "Failed - credits refunded"
        : "Ошибка - кредиты возвращены"
      : en
        ? "Failed"
        : "Ошибка";
  };

  return (
    <section
      data-testid="one-click-video-templates"
      className="mb-8 rounded-2xl border border-border bg-card p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-[var(--pill)] px-2.5 py-0.5 text-[11.5px] font-medium text-foreground">
            <Sparkles className="size-3" aria-hidden="true" />
            <span>{en ? "1-click video edit" : "Монтаж в 1 клик"}</span>
          </div>
          <h2 className="mt-2 text-[18px] font-semibold tracking-tight text-foreground">
            {en ? "1-click video templates" : "Видео-шаблоны в 1 клик"}
          </h2>
          <p className="mt-1 text-[13px] text-muted-foreground">
            {en
              ? "Pick a style, upload your talking video and paste the script - we assemble captions, sound and unique export automatically."
              : "Выбери стиль, загрузи видео и вставь текст - мы сами соберём титры, звук и уникальный экспорт 9:16."}
          </p>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {VIDEO_TEMPLATE_CATALOG.map((tpl) => {
          const active = tpl.id === selected.id;
          return (
            <button
              key={tpl.id}
              type="button"
              data-testid={`video-template-card-${tpl.id}`}
              onClick={() => {
                setSelectedId(tpl.id);
                setSlotInputs({});
              }}
              className={cn(
                "flex cursor-pointer flex-col justify-between rounded-xl border p-4 text-left transition-colors",
                active
                  ? "border-foreground bg-foreground/5"
                  : "border-border bg-background/40 hover:border-foreground/40",
              )}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[14.5px] font-semibold text-foreground">{tpl.title[lang]}</span>
                  <span className="rounded-full border border-border bg-[var(--pill)] px-2 py-0.5 text-[11.5px] font-semibold text-foreground">
                    {en ? `${tpl.credits} cr.` : `${tpl.credits} кр.`}
                  </span>
                </div>
                <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">
                  {tpl.description[lang]}
                </p>
              </div>
              <div className="mt-3 text-[11.5px] font-medium text-muted-foreground">
                {tpl.badge[lang]}
              </div>
            </button>
          );
        })}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <label className="mb-1.5 block text-[12.5px] font-medium text-foreground">
            {en ? "Source video (MP4 / MOV)" : "Исходное видео (MP4 / MOV)"}
          </label>
          <input
            ref={fileInputRef}
            type="file"
            accept="video/mp4,video/quicktime,video/webm"
            onChange={(e) => setVideoFile(e.target.files?.[0] ?? null)}
            className="hidden"
            data-testid="video-template-file-input"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex h-[94px] w-full cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border bg-background/40 px-3 text-center transition-colors hover:border-foreground/50"
          >
            {videoFile ? (
              <>
                <Film className="size-4 text-foreground" aria-hidden="true" />
                <span className="max-w-full truncate text-[12.5px] font-medium text-foreground">
                  {videoFile.name}
                </span>
                <span className="text-[11px] text-muted-foreground">
                  {(videoFile.size / (1024 * 1024)).toFixed(1)} {en ? "MB" : "МБ"}
                </span>
              </>
            ) : (
              <>
                <Upload className="size-4 text-muted-foreground" aria-hidden="true" />
                <span className="text-[12.5px] font-medium text-foreground">
                  {en ? "Choose video file" : "Выбрать видео"}
                </span>
                <span className="text-[11px] text-muted-foreground">
                  {en ? "Vertical 9:16 recommended" : "Лучше вертикальное 9:16"}
                </span>
              </>
            )}
          </button>
        </div>

        <div className="flex flex-col gap-3 lg:col-span-8">
          {selected.slotFields.length > 0 ? (
            <div
              className={cn(
                "grid grid-cols-1 gap-2.5",
                selected.slotFields.length >= 2 ? "sm:grid-cols-2" : "",
              )}
            >
              {selected.slotFields.map((field) => (
                <div key={field.key}>
                  <label className="mb-1 block text-[12px] font-medium text-foreground">
                    {field.label[lang]}
                  </label>
                  <input
                    type="text"
                    value={slotInputs[field.key] ?? ""}
                    onChange={(e) =>
                      setSlotInputs((prev) => ({ ...prev, [field.key]: e.target.value }))
                    }
                    placeholder={field.placeholder[lang]}
                    maxLength={field.maxLength ?? 180}
                    data-testid={`video-template-slot-${field.key}`}
                    className="h-9 w-full rounded-xl border border-border bg-background px-3 text-[12.5px] text-foreground placeholder:text-muted-foreground focus:border-foreground focus:outline-none"
                  />
                </div>
              ))}
            </div>
          ) : null}

          <div>
            <label className="mb-1.5 block text-[12.5px] font-medium text-foreground">
              {en ? "Approved script text (used for captions)" : "Текст ролика (пойдёт в субтитры)"}
            </label>
            <textarea
              rows={3}
              value={scriptText}
              onChange={(e) => setScriptText(e.target.value)}
              placeholder={
                en
                  ? "Paste the exact text spoken in your video..."
                  : "Вставь точный текст, который звучит в твоём ролике..."
              }
              maxLength={4000}
              data-testid="video-template-script-input"
              className="w-full resize-none rounded-xl border border-border bg-background p-3 text-[13px] text-foreground placeholder:text-muted-foreground focus:border-foreground focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12px] text-muted-foreground">
              {en
                ? "If rendering fails, credits are refunded automatically."
                : "Если сборка не пройдёт - кредиты вернутся автоматически."}
            </span>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSubmit()}
              data-testid="video-template-submit"
              className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-full bg-foreground px-5 text-[13px] font-semibold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              <span>
                {submitting
                  ? en
                    ? "Uploading..."
                    : "Отправляем..."
                  : en
                    ? `Assemble reel - ${selected.credits} credits`
                    : `Собрать ролик - ${selected.credits} кредитов`}
              </span>
            </button>
          </div>
        </div>
      </div>

      {!loadingList && renders.length > 0 ? (
        <div className="mt-5 border-t border-border pt-4">
          <h3 className="text-[13px] font-semibold text-foreground">
            {en ? "Your template renders" : "Твои сборки по шаблонам"}
          </h3>
          <ul className="mt-2.5 flex flex-col gap-2">
            {renders.slice(0, 6).map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background/40 px-3.5 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[13px] font-medium text-foreground">
                      {item.template_name}
                    </span>
                    <span className="shrink-0 rounded-full border border-border bg-[var(--pill)] px-2 py-0.5 text-[11px] font-medium text-foreground">
                      {statusLabel(item)}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-[12px] text-muted-foreground">
                    {item.script_text}
                  </p>
                </div>
                {item.status === "ready" && item.download_url ? (
                  <a
                    href={item.download_url}
                    download={`xreels-${item.template_id}.mp4`}
                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-[12px] font-semibold text-foreground transition-colors hover:border-foreground/50"
                  >
                    <Download className="size-3.5" aria-hidden="true" />
                    <span>{en ? "Download MP4" : "Скачать MP4"}</span>
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
