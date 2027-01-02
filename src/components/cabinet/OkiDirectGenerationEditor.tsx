import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  listGeneratedContent,
  type AudioRefItem,
  type GeneratedItem,
} from "@/lib/content.functions";
import { listAudioReferences } from "@/lib/audio-refs.functions";
import { isCarouselBackground } from "@/lib/carousel";
import { contentModel, type ContentModelGroup } from "@/lib/content-models";
import { downloadContentFile } from "@/lib/content-download-client";
import {
  resolveBrowserStorageUrl,
  resolveBrowserVideoUrl,
} from "@/integrations/supabase/browser-url";
import { ContentGenerationPanel } from "./ContentGenerationPanel";

const GROUPS: Record<"video" | "image", readonly ContentModelGroup[]> = {
  video: ["video"],
  image: ["image"],
};

function isPending(item: GeneratedItem) {
  return item.status === "queued" || item.status === "processing";
}

/** Редактор генерации из «Моего контента», встроенный в чат OKI. Результаты тоже остаются в чате. */
export function OkiDirectGenerationEditor({
  kind,
  lang,
  onOpenSubscription,
}: {
  kind: "video" | "image";
  lang: "ru" | "en";
  onOpenSubscription?: () => void;
}) {
  const en = lang === "en";
  const [gallery, setGallery] = useState<GeneratedItem[]>([]);
  const [audioRefs, setAudioRefs] = useState<AudioRefItem[]>([]);
  const [created, setCreated] = useState<GeneratedItem[]>([]);
  const [downloading, setDownloading] = useState<string | null>(null);

  const mergeResults = useCallback((items: GeneratedItem[]) => {
    setCreated((cur) =>
      cur.length
        ? cur.map((prev) => {
            const next = items.find((it) => it.id === prev.id);
            if (!next) return prev;
            // Не перезапускаем готовое видео из-за новой подписанной ссылки при опросе.
            if (prev.status === "ready" && prev.url && next.status === "ready") return prev;
            return next;
          })
        : cur,
    );
  }, []);

  useEffect(() => {
    let alive = true;
    Promise.resolve()
      .then(() => listGeneratedContent())
      .then((res) => {
        if (alive && res?.ok) {
          setGallery(res.items.filter((g) => !g.hidden && !isCarouselBackground(g)));
          mergeResults(res.items);
        }
      })
      .catch(() => undefined);
    Promise.resolve()
      .then(() => listAudioReferences())
      .then((res) => {
        if (alive && res?.ok) setAudioRefs(res.items);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [mergeResults]);

  const pending = created.some(isPending);
  useEffect(() => {
    if (!pending) return;
    let alive = true;
    let inFlight = false;
    const timer = window.setInterval(() => {
      if (inFlight) return;
      inFlight = true;
      listGeneratedContent()
        .then((res) => {
          if (alive && res?.ok) {
            setGallery(res.items.filter((g) => !g.hidden && !isCarouselBackground(g)));
            mergeResults(res.items);
          }
        })
        .catch(() => undefined)
        .finally(() => {
          inFlight = false;
        });
    }, 5000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [pending, mergeResults]);

  const galleryImages = useMemo(
    () => gallery.filter((g) => g.kind === "image" && Boolean(g.url)),
    [gallery],
  );

  const download = async (item: GeneratedItem) => {
    const url = item.downloadUrl || (item.url ? resolveBrowserStorageUrl(item.url) : "");
    if (!url || downloading) return;
    setDownloading(item.id);
    try {
      const res = await downloadContentFile({ url });
      if (!res.ok)
        toast.error(
          en
            ? "Could not download the file. Try again."
            : "Не получилось скачать файл. Попробуй ещё раз.",
        );
    } catch {
      toast.error(
        en
          ? "Could not download the file. Try again."
          : "Не получилось скачать файл. Попробуй ещё раз.",
      );
    } finally {
      setDownloading(null);
    }
  };

  return (
    <div className="w-full min-w-0 max-w-full space-y-3" data-testid={"oki-direct-editor-" + kind}>
      <ContentGenerationPanel
        inlineChat
        groups={GROUPS[kind]}
        showBannerLink={false}
        onOpenChat={() => undefined}
        onOpenSubscription={onOpenSubscription}
        galleryImages={galleryImages}
        galleryItems={gallery}
        audioRefs={audioRefs}
        onCreated={(item) => {
          setCreated((cur) => [item, ...cur.filter((x) => x.id !== item.id)]);
        }}
      />
      {created.map((item) => (
        <div
          key={item.id}
          className="w-full min-w-0 rounded-3xl border border-border bg-card p-3 text-foreground"
          data-testid="oki-direct-editor-result"
        >
          <div className="mb-2 break-words text-[13px] font-semibold text-muted-foreground">
            {contentModel(item.model).name}
          </div>
          {item.status === "ready" && item.url ? (
            <>
              {item.kind === "image" ? (
                <img
                  src={resolveBrowserStorageUrl(item.url)}
                  alt={item.prompt}
                  className="mx-auto block h-auto max-h-[520px] max-w-full rounded-2xl object-contain"
                />
              ) : (
                <video
                  src={resolveBrowserVideoUrl(item.url)}
                  controls
                  playsInline
                  preload="metadata"
                  className="mx-auto block max-h-[520px] w-full rounded-2xl bg-black object-contain"
                />
              )}
              <button
                type="button"
                onClick={() => void download(item)}
                disabled={downloading !== null}
                className="mt-2 inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border border-border bg-[var(--pill)] px-4 py-2 text-[13px] font-semibold text-foreground disabled:opacity-50"
              >
                {downloading === item.id ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="size-4" aria-hidden="true" />
                )}
                {en ? "Download" : "Скачать"}
              </button>
            </>
          ) : item.status === "failed" ? (
            <p role="alert" className="break-words text-[14px] text-foreground">
              {en
                ? "Generation failed. Change the description or photo and try again."
                : "Не получилось сгенерировать. Измени описание или фото и попробуй ещё раз."}
            </p>
          ) : (
            <p role="status" className="flex items-center gap-2 text-[14px] text-muted-foreground">
              <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden="true" />
              {item.kind === "image"
                ? en
                  ? "Creating your image..."
                  : "Создаю картинку..."
                : en
                  ? "Creating your video..."
                  : "Создаю видео..."}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}
