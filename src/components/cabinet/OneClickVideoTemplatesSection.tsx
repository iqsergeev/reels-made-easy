import { templateFetch } from "@/lib/video-templates/client-fetch";
import {
  TEMPLATE_DESCRIPTION_MAX,
  TEMPLATE_PHOTOS_MAX,
  TEMPLATE_SCRIPT_MAX,
} from "@/lib/video-templates/remix";
import { listAvatars } from "@/lib/user-avatars.functions";
import { hasOwnShowcasePreview, versionedPreview } from "@/lib/video-templates/previews";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Download,
  Eye,
  EyeOff,
  Film,
  Image as ImageIcon,
  Layers,
  Loader2,
  Mic,
  Pause,
  Pencil,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  UserRound,
  Volume2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { updateLiveCredits } from "@/lib/oki-chat-activity";
import { OKI_VOICES } from "@/lib/oki-voices";
import { listUserAvatarsFn } from "@/lib/modules.functions";
import { VIDEO_TEMPLATE_CATALOG } from "@/lib/video-templates/catalog";
import {
  dynamicRowToUnifiedEntry,
  mergeCatalogWithDynamicTemplates,
  type DynamicVideoTemplate,
  type TemplateScope,
  type UnifiedTemplateEntry,
} from "@/lib/video-templates/dynamic";
import {
  ASSEMBLY_FORMAT_META,
  NICHE_SHOWCASE_TEMPLATES,
  TEMPLATE_NICHE_TABS,
  getNicheLabel,
  type TemplateAssemblyFormat,
  type TemplateNicheFilter,
} from "@/lib/video-templates/niche-showcase";
import { ReferenceTemplateBuilderModal } from "./ReferenceTemplateBuilderModal";

interface RenderHistoryItem {
  id: string;
  template_id: string;
  template_name: string;
  status: "generating_video" | "queued" | "processing" | "ready" | "failed";
  mode?: "video_montage" | "photo_to_video_montage";
  assembly_format?: TemplateAssemblyFormat;
  script_text: string;
  duration_sec: number | null;
  credits_charged: number;
  credits_refunded: boolean;
  generated_content_id?: string | null;
  error: string | null;
  download_url: string | null;
  created_at: string;
}

interface SavedAvatarOption {
  id: string;
  name: string;
}

interface OneClickVideoTemplatesSectionProps {
  lang: "ru" | "en";
}

type SectionTab = "global" | "mine" | "admin";

function isRemixEntry(t: UnifiedTemplateEntry): boolean {
  return (
    t.source === "builtin" || (t.mode === "video_montage" && t.assemblyFormat === "avatar_voice")
  );
}

let activeShowcaseStop: (() => void) | null = null;

function FormatIcon({ format }: { format: TemplateAssemblyFormat }) {
  if (format === "object_scenes") return <ImageIcon className="size-3" aria-hidden="true" />;
  if (format === "hybrid") return <Layers className="size-3" aria-hidden="true" />;
  return <UserRound className="size-3" aria-hidden="true" />;
}

function ShowcaseTemplateCard({
  tpl,
  lang,
  active,
  onSelect,
  onWatch,
  onDelete,
}: {
  tpl: UnifiedTemplateEntry;
  lang: "ru" | "en";
  active: boolean;
  onSelect: () => void;
  onWatch: () => void;
  onDelete?: (() => void) | undefined;
}) {
  const en = lang === "en";
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [playing, setPlaying] = useState(false);

  const stopVideo = useCallback(() => {
    setPlaying(false);
    const v = videoRef.current;
    if (v) {
      v.pause();
      try {
        v.currentTime = 0;
      } catch {
        // metadata not ready yet
      }
    }
  }, []);

  const stopRef = useRef(stopVideo);
  stopRef.current = stopVideo;

  useEffect(() => {
    return () => {
      if (activeShowcaseStop === stopRef.current) {
        activeShowcaseStop = null;
      }
    };
  }, []);

  const startVideo = () => {
    const v = videoRef.current;
    if (!v || !tpl.previewVideoUrl) return;
    if (activeShowcaseStop && activeShowcaseStop !== stopRef.current) {
      activeShowcaseStop();
    }
    activeShowcaseStop = stopRef.current;
    setPlaying(true);
    void v.play().catch(() => {
      setPlaying(false);
    });
  };

  const togglePlayback = (e: React.MouseEvent) => {
    e.stopPropagation();
    stopVideo();
    if (activeShowcaseStop === stopRef.current) activeShowcaseStop = null;
    onWatch();
  };

  return (
    <div
      data-testid={`template-card-${tpl.slug}`}
      data-niche={tpl.niche}
      data-format={tpl.assemblyFormat}
      onClick={onSelect}
      onMouseEnter={startVideo}
      onMouseLeave={stopVideo}
      className={cn(
        "group flex min-w-0 cursor-pointer flex-col overflow-hidden rounded-2xl border transition-colors",
        active
          ? "border-foreground bg-[var(--pill)]"
          : "border-border bg-background hover:bg-muted/40",
      )}
    >
      {/* Вертикальное живое видео-превью 9:16 */}
      <div className="relative aspect-[9/16] w-full overflow-hidden bg-black">
        {tpl.previewVideoUrl ? (
          <video
            ref={videoRef}
            src={versionedPreview(tpl.previewVideoUrl)}
            poster={versionedPreview(tpl.posterUrl ?? tpl.previewUrl)}
            muted
            loop
            playsInline
            preload="none"
            className="h-full w-full object-cover"
          />
        ) : tpl.posterUrl || tpl.previewUrl ? (
          <img
            src={tpl.posterUrl ?? tpl.previewUrl ?? ""}
            alt={tpl.title[lang]}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-[var(--pill)] text-muted-foreground">
            <Film className="size-8" />
          </div>
        )}

        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between gap-2 p-2.5">
          <span className="rounded-full bg-black/70 px-2.5 py-0.5 text-[10.5px] font-medium text-white backdrop-blur-sm">
            {getNicheLabel(tpl.niche, lang)}
          </span>
          <span className="rounded-full bg-black/70 px-2 py-0.5 text-[10.5px] font-medium text-white backdrop-blur-sm">
            {tpl.credits} {en ? "cr." : "кр."}
          </span>
        </div>

        {tpl.previewKind && (
          <span
            data-testid={`template-preview-kind-${tpl.slug}`}
            className="pointer-events-none absolute bottom-2.5 left-2.5 rounded-full bg-black/70 px-2 py-1 text-[10.5px] font-medium text-white backdrop-blur-sm"
          >
            {tpl.previewKind === "teaser"
              ? en
                ? "Short teaser"
                : "Короткий тизер"
              : en
                ? `Sample ${tpl.previewSec ?? ""}s`
                : `Образец ${tpl.previewSec ?? ""} с`}
          </span>
        )}

        {tpl.previewVideoUrl && (
          <button
            type="button"
            onClick={togglePlayback}
            data-testid={`template-watch-${tpl.slug}`}
            aria-label={en ? "Watch sample with sound" : "Смотреть образец со звуком"}
            className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-full bg-black/70 px-2.5 py-1.5 text-[11px] font-medium text-white backdrop-blur-sm transition-opacity hover:bg-black/85"
          >
            {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
            <Volume2 className="size-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Информация по шаблону */}
      <div className="flex min-w-0 flex-1 flex-col p-3.5">
        <div className="flex items-start justify-between gap-2">
          <h3 className="line-clamp-2 text-[14px] font-semibold leading-snug text-foreground">
            {tpl.title[lang]}
          </h3>
          {onDelete && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
              className="shrink-0 rounded-md p-1 text-muted-foreground hover:bg-card hover:text-foreground"
              aria-label={en ? "Delete template" : "Удалить шаблон"}
            >
              <Trash2 className="size-3.5" />
            </button>
          )}
        </div>

        {/* Бейдж формата сборки */}
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span
            data-testid={`template-format-badge-${tpl.slug}`}
            className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-0.5 text-[11px] font-medium text-foreground"
          >
            <FormatIcon format={tpl.assemblyFormat} />
            <span>{tpl.badge[lang]}</span>
          </span>
        </div>

        <p className="mt-2 line-clamp-2 text-[12px] leading-relaxed text-muted-foreground">
          {tpl.description[lang]}
        </p>

        {/* Блок «Что нужно загрузить» */}
        <div
          data-testid={`template-required-inputs-${tpl.slug}`}
          className="mt-3 rounded-xl border border-border bg-card px-2.5 py-2"
        >
          <div className="text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">
            {en ? "What to upload" : "Что нужно загрузить"}
          </div>
          <div className="mt-0.5 text-[12px] font-medium leading-snug text-foreground">
            {tpl.requiredInputs[lang]}
          </div>
        </div>

        <div
          data-testid={`template-price-${tpl.slug}`}
          className="mt-2.5 text-[12px] text-muted-foreground"
        >
          {en ? `Price: ${tpl.credits} credits per reel` : `Цена: ${tpl.credits} кредитов за ролик`}
        </div>

        <button
          type="button"
          data-testid={`template-remix-${tpl.slug}`}
          onClick={(e) => {
            e.stopPropagation();
            onSelect();
          }}
          className={cn(
            "mt-3 w-full rounded-xl px-3 py-2 text-[12.5px] font-medium transition-colors",
            active
              ? "bg-foreground text-background"
              : "border border-border bg-[var(--pill)] text-foreground hover:bg-muted",
          )}
        >
          {active
            ? en
              ? "Selected - configure below"
              : "Выбран - настрой ниже"
            : en
              ? "Make a remix"
              : "Сделать ремикс"}
        </button>
      </div>
    </div>
  );
}

export function OneClickVideoTemplatesSection({ lang }: OneClickVideoTemplatesSectionProps) {
  const en = lang === "en";
  const [activeTab, setActiveTab] = useState<SectionTab>("global");
  const [selectedNiche, setSelectedNiche] = useState<TemplateNicheFilter>("all");
  const [isAdmin, setIsAdmin] = useState(false);
  const [globalDynamic, setGlobalDynamic] = useState<DynamicVideoTemplate[]>([]);
  const [userDynamic, setUserDynamic] = useState<DynamicVideoTemplate[]>([]);
  const [adminGlobalAll, setAdminGlobalAll] = useState<DynamicVideoTemplate[]>([]);

  const [selectedId, setSelectedId] = useState<string>(NICHE_SHOWCASE_TEMPLATES[0]!.id);
  const [savedAvatars, setSavedAvatars] = useState<SavedAvatarOption[]>([]);
  const [avatarId, setAvatarId] = useState<string>("");
  const [voiceId, setVoiceId] = useState<string>(OKI_VOICES[0]?.id ?? "");
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [floorplanFile, setFloorplanFile] = useState<File | null>(null);
  const [interiorTransform, setInteriorTransform] = useState<boolean>(false);
  const [scriptText, setScriptText] = useState("");
  const [extraPhotos, setExtraPhotos] = useState<File[]>([]);
  const [objectDescription, setObjectDescription] = useState("");
  const [voiceMode, setVoiceMode] = useState<"tts" | "original">("tts");
  const [watching, setWatching] = useState<UnifiedTemplateEntry | null>(null);
  const [slotInputs, setSlotInputs] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [renders, setRenders] = useState<RenderHistoryItem[]>([]);
  const [loadingList, setLoadingList] = useState(true);

  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const floorplanInputRef = useRef<HTMLInputElement | null>(null);
  const formRef = useRef<HTMLDivElement | null>(null);

  const [builderOpen, setBuilderOpen] = useState<{
    scope: TemplateScope;
    editing?: DynamicVideoTemplate | null;
  } | null>(null);

  const globalTemplates = useMemo(
    () =>
      mergeCatalogWithDynamicTemplates(
        VIDEO_TEMPLATE_CATALOG,
        globalDynamic.filter(hasOwnShowcasePreview),
      ),
    [globalDynamic],
  );
  const userTemplates = useMemo(() => userDynamic.map(dynamicRowToUnifiedEntry), [userDynamic]);

  const nicheCounts = useMemo(() => {
    const counts: Record<TemplateNicheFilter, number> = {
      all: globalTemplates.length,
      real_estate: 0,
      business_marketing: 0,
      beauty: 0,
      content: 0,
    };
    for (const tpl of globalTemplates) {
      counts[tpl.niche] = (counts[tpl.niche] ?? 0) + 1;
    }
    return counts;
  }, [globalTemplates]);

  const visibleTemplates = useMemo(() => {
    if (activeTab === "mine") return userTemplates;
    if (selectedNiche === "all") return globalTemplates;
    return globalTemplates.filter((t) => t.niche === selectedNiche);
  }, [activeTab, selectedNiche, globalTemplates, userTemplates]);

  const allSelectable = useMemo(
    () => [...userTemplates, ...globalTemplates],
    [userTemplates, globalTemplates],
  );

  const selected: UnifiedTemplateEntry | undefined =
    visibleTemplates.find((t) => t.id === selectedId) ??
    visibleTemplates[0] ??
    allSelectable.find((t) => t.id === selectedId) ??
    globalTemplates[0];

  const handleSelectTemplate = (tpl: UnifiedTemplateEntry, scrollToForm = false) => {
    setSelectedId(tpl.id);
    setSlotInputs({});
    setMediaFile(null);
    setExtraPhotos([]);
    setVoiceMode("tts");
    setVideoFile(null);
    setFloorplanFile(null);
    setInteriorTransform(tpl.slug === "re-unfinished-to-interior");
    if (photoInputRef.current) photoInputRef.current.value = "";
    if (videoInputRef.current) videoInputRef.current.value = "";
    if (floorplanInputRef.current) floorplanInputRef.current.value = "";
    if (scrollToForm && formRef.current) {
      formRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const fetchCatalog = useCallback(async () => {
    try {
      const res = await templateFetch("/api/video-templates/catalog", { credentials: "include" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        ok?: boolean;
        isAdmin?: boolean;
        globalTemplates?: DynamicVideoTemplate[];
        userTemplates?: DynamicVideoTemplate[];
        adminGlobalTemplates?: DynamicVideoTemplate[];
      };
      if (data.ok) {
        setIsAdmin(Boolean(data.isAdmin));
        setGlobalDynamic(Array.isArray(data.globalTemplates) ? data.globalTemplates : []);
        setUserDynamic(Array.isArray(data.userTemplates) ? data.userTemplates : []);
        setAdminGlobalAll(
          Array.isArray(data.adminGlobalTemplates) ? data.adminGlobalTemplates : [],
        );
      }
    } catch {
      // Встроенная витрина остаётся доступна при временной ошибке сети
    }
  }, []);

  const fetchRenders = useCallback(async () => {
    try {
      const res = await templateFetch("/api/video-templates/renders", { credentials: "include" });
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

  const fetchAvatars = useCallback(async () => {
    const [mine, linked] = await Promise.allSettled([
      listAvatars(),
      listUserAvatarsFn({ data: { own: true } }),
    ]);
    const list: SavedAvatarOption[] = [];
    if (mine.status === "fulfilled" && mine.value?.ok) {
      for (const a of mine.value.items) {
        if (a.files.some((f) => f.kind === "video")) list.push({ id: `ua:${a.id}`, name: a.name });
      }
    }
    const res = linked.status === "fulfilled" ? linked.value : null;
    if (res && "ok" in res && res.ok && Array.isArray(res.items)) {
      for (const a of res.items) {
        if (a && typeof a.id === "string") list.push({ id: a.id, name: a.name || a.id });
      }
    }
    setSavedAvatars(list);
    if (list.length > 0) setAvatarId((prev) => prev || list[0]!.id);
  }, []);

  useEffect(() => {
    void fetchCatalog();
    void fetchRenders();
    void fetchAvatars();
  }, [fetchCatalog, fetchRenders, fetchAvatars]);

  const hasActive = renders.some(
    (r) => r.status === "generating_video" || r.status === "queued" || r.status === "processing",
  );
  useEffect(() => {
    if (!hasActive) return;
    const timer = window.setInterval(() => {
      void fetchRenders();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [hasActive, fetchRenders]);

  const handleTogglePublish = async (tpl: DynamicVideoTemplate) => {
    try {
      const res = await templateFetch("/api/video-templates/catalog", {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: tpl.id, is_published: !tpl.is_published }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error || "Ошибка обновления");
      toast.success(
        !tpl.is_published
          ? en
            ? "Template published"
            : "Шаблон опубликован"
          : en
            ? "Template hidden"
            : "Шаблон скрыт",
      );
      await fetchCatalog();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : en ? "Update failed" : "Не получилось обновить шаблон",
      );
    }
  };

  const handleDeleteTemplate = async (tpl: DynamicVideoTemplate) => {
    try {
      const res = await templateFetch(
        `/api/video-templates/catalog?id=${encodeURIComponent(tpl.id)}`,
        {
          method: "DELETE",
          credentials: "include",
        },
      );
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error || "Ошибка удаления");
      toast.success(en ? "Template deleted" : "Шаблон удалён");
      await fetchCatalog();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : en ? "Delete failed" : "Не получилось удалить шаблон",
      );
    }
  };

  const uploadSingleFile = async (file: File, kind: "image" | "video"): Promise<string> => {
    const upRes = await templateFetch("/api/video-templates/upload-url", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fileName: file.name, kind }),
    });
    const upData = (await upRes.json()) as {
      ok?: boolean;
      uploadUrl?: string;
      objectPath?: string;
      error?: string;
    };
    if (!upRes.ok || !upData.ok || !upData.uploadUrl || !upData.objectPath) {
      throw new Error(
        upData.error || (en ? "Failed to prepare upload" : "Не удалось подготовить загрузку файла"),
      );
    }

    const putRes = await fetch(upData.uploadUrl, {
      method: "PUT",
      headers: {
        "Content-Type": file.type || (kind === "image" ? "image/jpeg" : "video/mp4"),
      },
      body: file,
    });
    if (!putRes.ok) {
      throw new Error(en ? "File upload failed" : "Не удалось загрузить файл");
    }
    return upData.objectPath;
  };

  const handleSubmit = async () => {
    if (!selected) return;
    const fmt = selected.assemblyFormat;
    const needsPhoto = fmt === "object_scenes" || fmt === "hybrid";
    const needsAvatarOrVideo = fmt === "avatar_voice" || fmt === "hybrid";

    if (needsPhoto && !mediaFile) {
      toast.error(
        en
          ? "Upload an object or product photo first"
          : "Сначала загрузи фото объекта или продукта",
      );
      return;
    }
    if (needsAvatarOrVideo && !avatarId && !videoFile) {
      toast.error(
        en
          ? "Pick your avatar or upload a talking video"
          : "Выбери свой аватар или загрузи видео для этого шаблона",
      );
      return;
    }
    const remix = isRemixEntry(selected);
    if (
      remix
        ? !scriptText.trim() && !objectDescription.trim()
        : fmt === "avatar_voice" && !scriptText.trim()
    ) {
      toast.error(
        remix
          ? en
            ? "Add a description or the script text"
            : "Добавь описание или текст ролика"
          : en
            ? "Enter the short script text"
            : "Введи короткий текст для озвучки и субтитров",
      );
      return;
    }

    setSubmitting(true);
    try {
      let sourcePhotoPath: string | null = null;
      let floorplanPhotoPath: string | null = null;
      let sourceVideoPath: string | null = null;

      if (needsPhoto && mediaFile) {
        sourcePhotoPath = await uploadSingleFile(mediaFile, "image");
      }
      const extraPhotoPaths: string[] = [];
      if (remix && needsPhoto) {
        for (const f of extraPhotos.slice(0, TEMPLATE_PHOTOS_MAX - 1))
          extraPhotoPaths.push(await uploadSingleFile(f, "image"));
      }
      const beforeAfter = remix && selected.slug === "beauty-before-after-scenes";
      let afterPhotoPath: string | null = null;
      if (needsPhoto && floorplanFile) {
        const p = await uploadSingleFile(floorplanFile, "image");
        if (beforeAfter) afterPhotoPath = p;
        else floorplanPhotoPath = p;
      }
      if (needsAvatarOrVideo && videoFile) {
        sourceVideoPath = await uploadSingleFile(videoFile, "video");
      }

      const slotValues: Record<string, string> = {};
      for (const field of selected.slotFields) {
        const val = (slotInputs[field.key] ?? "").trim();
        if (val) slotValues[field.key] = val;
      }

      const enqRes = await templateFetch("/api/video-templates/renders", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          template_id: selected.slug,
          assembly_format: fmt,
          avatar_id: needsAvatarOrVideo && avatarId ? avatarId : null,
          voice_id: voiceId || null,
          interior_transform: needsPhoto ? interiorTransform : false,
          source_photo_path: sourcePhotoPath,
          floorplan_photo_path: floorplanPhotoPath,
          source_video_path: sourceVideoPath,
          script_text: scriptText.trim(),
          ...(remix
            ? {
                extra_photo_paths: extraPhotoPaths,
                after_photo_path: afterPhotoPath,
                object_description: objectDescription.trim(),
                voice_mode: canKeepOriginal ? voiceMode : "tts",
              }
            : {}),
          language: lang,
          slot_values: slotValues,
        }),
      });
      const enqData = (await enqRes.json()) as {
        ok?: boolean;
        error?: string;
        requiredCredits?: number;
        creditsBalance?: number;
      };
      if (!enqRes.ok || !enqData.ok) {
        if (enqData.error === "insufficient_credits") {
          toast.error(
            en
              ? `Not enough credits (need ${enqData.requiredCredits ?? selected.credits})`
              : `Не хватает кредитов (нужно ${enqData.requiredCredits ?? selected.credits})`,
          );
          return;
        }
        throw new Error(
          enqData.error || (en ? "Failed to start render" : "Не удалось запустить сборку"),
        );
      }

      if (typeof enqData.creditsBalance === "number") {
        updateLiveCredits({ balance: enqData.creditsBalance });
      }
      toast.success(
        needsPhoto
          ? en
            ? "Scene generation started - finished reel will appear here and in My Content"
            : "Сборка сцен запущена - готовый ролик появится здесь и в «Моём контенте»"
          : en
            ? "Added to render queue - finished reel will appear here and in My Content"
            : "Ролик поставлен в очередь - готовый файл появится здесь и в «Моём контенте»",
      );
      setMediaFile(null);
      setExtraPhotos([]);
      setObjectDescription("");
      setVideoFile(null);
      setFloorplanFile(null);
      setScriptText("");
      setSlotInputs({});
      if (photoInputRef.current) photoInputRef.current.value = "";
      if (videoInputRef.current) videoInputRef.current.value = "";
      if (floorplanInputRef.current) floorplanInputRef.current.value = "";
      await fetchRenders();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : en ? "Render failed" : "Ошибка запуска сборки",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const statusLabel = (item: RenderHistoryItem) => {
    if (item.status === "generating_video")
      return en ? "Generating scenes..." : "Собираем сцены по фото...";
    if (item.status === "queued") return en ? "In queue" : "В очереди сборки";
    if (item.status === "processing") return en ? "Rendering..." : "Собирается ролик...";
    if (item.status === "ready") {
      return item.generated_content_id
        ? en
          ? "Ready - saved to My Content"
          : "Готово - в «Моём контенте»"
        : en
          ? "Ready"
          : "Готово";
    }
    return item.credits_refunded
      ? en
        ? "Failed - credits refunded"
        : "Ошибка - кредиты возвращены"
      : en
        ? "Failed"
        : "Ошибка";
  };

  const selectedFormat: TemplateAssemblyFormat = selected?.assemblyFormat ?? "avatar_voice";
  const showAvatarControls = selectedFormat === "avatar_voice" || selectedFormat === "hybrid";
  const showPhotoControls = selectedFormat === "object_scenes" || selectedFormat === "hybrid";
  const isRemix = Boolean(selected && isRemixEntry(selected));
  const showInteriorToggle = showPhotoControls && Boolean(selected?.supportsInteriorTransform);
  const canKeepOriginal =
    isRemix && showAvatarControls && (Boolean(videoFile) || avatarId.startsWith("ua:"));

  return (
    <section
      data-testid="one-click-video-templates"
      className="mb-8 min-w-0 overflow-x-hidden rounded-2xl border border-border bg-card p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-[var(--pill)] px-2.5 py-0.5 text-[11.5px] font-medium text-foreground">
            <Sparkles className="size-3" aria-hidden="true" />
            <span>{en ? "Ready video templates" : "Готовые видео-шаблоны"}</span>
          </div>
          <h2 className="mt-2 text-[18px] font-semibold tracking-tight text-foreground">
            {en ? "Video templates by niche" : "Витрина видео-шаблонов по нишам"}
          </h2>
          <p className="mt-1 text-[13px] text-muted-foreground">
            {en
              ? "Pick your niche, watch a live example of the finished reel, and assemble yours with your avatar, voice, or object photos."
              : "Выбери свою нишу, посмотри живой пример готового ролика и собери такой же 9:16 со своим аватаром, голосом или фото объекта."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setBuilderOpen({ scope: "user" })}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-[var(--pill)] px-3 py-2 text-[12.5px] font-medium text-foreground transition-colors hover:bg-muted"
          >
            <Plus className="size-3.5" />
            <span>{en ? "From my reference" : "Создать из своего видео"}</span>
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setBuilderOpen({ scope: "global" })}
              className="inline-flex items-center gap-1.5 rounded-xl bg-foreground px-3 py-2 text-[12.5px] font-medium text-background transition-opacity hover:opacity-90"
            >
              <Plus className="size-3.5" />
              <span>{en ? "Add global template" : "Добавить шаблон из референса"}</span>
            </button>
          )}
        </div>
      </div>

      {/* Вкладки раздела (Витрина / Мои шаблоны / Управление) */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveTab("global")}
          className={cn(
            "rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-colors",
            activeTab === "global"
              ? "bg-foreground text-background"
              : "bg-[var(--pill)] text-foreground hover:bg-muted",
          )}
        >
          {en ? "Showcase" : "Витрина шаблонов"} ({globalTemplates.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("mine")}
          className={cn(
            "rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-colors",
            activeTab === "mine"
              ? "bg-foreground text-background"
              : "bg-[var(--pill)] text-foreground hover:bg-muted",
          )}
        >
          {en ? "My templates" : "Мои шаблоны"} ({userTemplates.length})
        </button>
        {isAdmin && (
          <button
            type="button"
            onClick={() => setActiveTab("admin")}
            className={cn(
              "rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-colors",
              activeTab === "admin"
                ? "bg-foreground text-background"
                : "bg-[var(--pill)] text-foreground hover:bg-muted",
            )}
          >
            {en ? "Manage global" : "Управление общими"} ({adminGlobalAll.length})
          </button>
        )}
      </div>

      {/* Фильтр по нишам */}
      {activeTab === "global" && (
        <div
          data-testid="niche-filter-tabs"
          className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-border pt-3"
        >
          {TEMPLATE_NICHE_TABS.map((tab) => {
            const isActive = selectedNiche === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`niche-tab-${tab.id}`}
                onClick={() => setSelectedNiche(tab.id)}
                className={cn(
                  "rounded-full px-3 py-1 text-[12px] font-medium transition-colors",
                  isActive
                    ? "bg-foreground text-background"
                    : "border border-border bg-[var(--pill)] text-foreground hover:bg-muted",
                )}
              >
                {tab.label[lang]} ({nicheCounts[tab.id]})
              </button>
            );
          })}
        </div>
      )}

      {/* Админская вкладка управления общими динамическими шаблонами */}
      {activeTab === "admin" && isAdmin ? (
        <div className="mt-4 space-y-2.5">
          {adminGlobalAll.length === 0 ? (
            <div className="rounded-xl border border-border bg-background p-4 text-[13px] text-muted-foreground">
              {en
                ? "No dynamic global templates yet. Click «Add global template» to analyze a reference video."
                : "Пока нет динамических шаблонов. Нажми «Добавить шаблон из референса», чтобы разобрать видео-пример и опубликовать его в витрине."}
            </div>
          ) : (
            adminGlobalAll.map((tpl) => {
              const unified = dynamicRowToUnifiedEntry(tpl);
              return (
                <div
                  key={tpl.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background p-3.5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {unified.posterUrl ? (
                      <img
                        src={unified.posterUrl}
                        alt={tpl.title_ru}
                        className="h-14 w-9 shrink-0 rounded-lg border border-border object-cover"
                      />
                    ) : (
                      <div className="flex h-14 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-[var(--pill)] text-foreground">
                        <Film className="size-4" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-[13.5px] font-semibold text-foreground">
                          {tpl.title_ru}
                        </span>
                        <span className="rounded-full bg-[var(--pill)] px-2 py-0.5 text-[10.5px] font-medium text-foreground">
                          {getNicheLabel(unified.niche, lang)}
                        </span>
                        <span className="rounded-full bg-[var(--pill)] px-2 py-0.5 text-[10.5px] font-medium text-foreground">
                          {unified.badge[lang]}
                        </span>
                        <span className="rounded-full bg-[var(--pill)] px-2 py-0.5 text-[10.5px] font-medium text-foreground">
                          {tpl.is_published
                            ? en
                              ? "Published"
                              : "Опубликован"
                            : en
                              ? "Hidden"
                              : "Скрыт"}
                        </span>
                      </div>
                      <p className="mt-0.5 line-clamp-1 text-[12px] text-muted-foreground">
                        {tpl.description_ru} · {tpl.credits_cost} {en ? "credits" : "кредитов"}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleTogglePublish(tpl)}
                      className="inline-flex items-center gap-1 rounded-lg border border-border bg-[var(--pill)] px-2.5 py-1.5 text-[12px] font-medium text-foreground hover:bg-muted"
                    >
                      {tpl.is_published ? (
                        <EyeOff className="size-3.5" />
                      ) : (
                        <Eye className="size-3.5" />
                      )}
                      <span>
                        {tpl.is_published
                          ? en
                            ? "Hide"
                            : "Скрыть"
                          : en
                            ? "Publish"
                            : "Опубликовать"}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setBuilderOpen({ scope: "global", editing: tpl })}
                      className="inline-flex items-center gap-1 rounded-lg border border-border bg-[var(--pill)] px-2.5 py-1.5 text-[12px] font-medium text-foreground hover:bg-muted"
                    >
                      <Pencil className="size-3.5" />
                      <span>{en ? "Edit" : "Изменить"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteTemplate(tpl)}
                      className="inline-flex items-center gap-1 rounded-lg border border-border bg-[var(--pill)] px-2.5 py-1.5 text-[12px] font-medium text-foreground hover:bg-muted"
                      aria-label={en ? "Delete" : "Удалить"}
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
        <>
          {/* Сетка карточек шаблонов с живым видео-превью */}
          {visibleTemplates.length === 0 ? (
            <div className="mt-4 rounded-xl border border-border bg-background p-5 text-center">
              <p className="text-[13px] text-muted-foreground">
                {activeTab === "mine"
                  ? en
                    ? "You have no personal templates yet. Upload any reference video to reuse its visual style."
                    : "У тебя пока нет личных шаблонов. Загрузи понравившееся видео-пример - мы разберём его, и ты сможешь собирать ролики по нему."
                  : en
                    ? "No templates in this niche yet."
                    : "В этой нише пока нет шаблонов."}
              </p>
              {activeTab === "mine" && (
                <button
                  type="button"
                  onClick={() => setBuilderOpen({ scope: "user" })}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-foreground px-4 py-2 text-[13px] font-medium text-background hover:opacity-90"
                >
                  <Plus className="size-4" />
                  <span>{en ? "Create from reference" : "Создать шаблон из видео"}</span>
                </button>
              )}
            </div>
          ) : (
            <div
              data-testid="niche-templates-grid"
              className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
            >
              {visibleTemplates.map((tpl) => {
                const rawUserTpl =
                  tpl.source === "user" ? userDynamic.find((d) => d.id === tpl.dbId) : null;
                return (
                  <ShowcaseTemplateCard
                    key={tpl.id}
                    tpl={tpl}
                    lang={lang}
                    active={tpl.id === selected?.id}
                    onSelect={() => handleSelectTemplate(tpl, true)}
                    onWatch={() => setWatching(tpl)}
                    onDelete={
                      tpl.source === "user" && rawUserTpl
                        ? () => void handleDeleteTemplate(rawUserTpl)
                        : undefined
                    }
                  />
                );
              })}
            </div>
          )}

          {/* Форма запуска сборки под формат выбранного шаблона */}
          {selected && (
            <div
              ref={formRef}
              data-testid="template-launch-form"
              className="mt-6 rounded-2xl border border-border bg-background p-4 sm:p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border pb-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-[15px] font-semibold text-foreground">
                      {selected.title[lang]}
                    </h3>
                    <span className="inline-flex items-center gap-1 rounded-full border border-border bg-[var(--pill)] px-2.5 py-0.5 text-[11px] font-medium text-foreground">
                      <FormatIcon format={selectedFormat} />
                      <span>{ASSEMBLY_FORMAT_META[selectedFormat].badge[lang]}</span>
                    </span>
                  </div>
                  <p className="mt-1 text-[12.5px] text-muted-foreground">
                    {ASSEMBLY_FORMAT_META[selectedFormat].summary[lang]}
                  </p>
                </div>
                <span className="shrink-0 rounded-full border border-border bg-[var(--pill)] px-2.5 py-1 text-[12px] font-medium text-foreground">
                  {selected.credits} {en ? "credits" : "кредитов"}
                </span>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
                {/* Левая колонка: аватар / фото / планировка / голос */}
                <div className="space-y-3.5">
                  {showAvatarControls && (
                    <div className="space-y-2">
                      <label className="block text-[12.5px] font-medium text-foreground">
                        {en ? "Avatar or your video" : "Твой аватар или видео в кадре"}
                      </label>
                      {savedAvatars.length > 0 && (
                        <select
                          value={avatarId}
                          onChange={(e) => setAvatarId(e.target.value)}
                          className="w-full rounded-xl border border-border bg-card px-3 py-2 text-[13px] text-foreground focus:outline-none focus:ring-1 focus:ring-foreground"
                        >
                          <option value="">
                            {en
                              ? "Upload my own video instead"
                              : "Загрузить своё видео вместо аватара"}
                          </option>
                          {savedAvatars.map((av) => (
                            <option key={av.id} value={av.id}>
                              {av.name}
                            </option>
                          ))}
                        </select>
                      )}
                      <input
                        ref={videoInputRef}
                        type="file"
                        accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
                        onChange={(e) => {
                          const f = e.target.files?.[0] ?? null;
                          setVideoFile(f);
                          if (f && isRemix) setVoiceMode("original");
                        }}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => videoInputRef.current?.click()}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-card px-3 py-2.5 text-[12.5px] font-medium text-foreground transition-colors hover:bg-muted"
                      >
                        <Upload className="size-4 shrink-0" />
                        <span className="truncate">
                          {videoFile
                            ? `${videoFile.name} (${(videoFile.size / 1024 / 1024).toFixed(1)} MB)`
                            : savedAvatars.length > 0
                              ? en
                                ? "Or upload your video (MP4/MOV)"
                                : "Или загрузи своё видео (MP4/MOV)"
                              : en
                                ? "Upload your video (MP4/MOV)"
                                : "Загрузить своё видео (MP4/MOV)"}
                        </span>
                      </button>
                    </div>
                  )}

                  {showPhotoControls && (
                    <div className="space-y-2.5">
                      <div>
                        <label className="block text-[12.5px] font-medium text-foreground">
                          {selected.niche === "real_estate"
                            ? en
                              ? "Property photo (JPG, PNG, WEBP)"
                              : "Фото объекта (JPG, PNG, WEBP)"
                            : en
                              ? "Object or product photo (JPG, PNG, WEBP)"
                              : "Фото объекта или продукта (JPG, PNG, WEBP)"}
                        </label>
                        <input
                          ref={photoInputRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                          multiple={isRemix}
                          onChange={(e) => {
                            const files = Array.from(e.target.files ?? []);
                            setMediaFile(files[0] ?? null);
                            setExtraPhotos(isRemix ? files.slice(1, TEMPLATE_PHOTOS_MAX) : []);
                          }}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => photoInputRef.current?.click()}
                          className="mt-1.5 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-card px-3 py-2.5 text-[12.5px] font-medium text-foreground transition-colors hover:bg-muted"
                        >
                          <Upload className="size-4 shrink-0" />
                          <span className="truncate">
                            {mediaFile
                              ? extraPhotos.length > 0
                                ? en
                                  ? `${extraPhotos.length + 1} photos selected`
                                  : `Выбрано фото: ${extraPhotos.length + 1}`
                                : `${mediaFile.name} (${(mediaFile.size / 1024 / 1024).toFixed(1)} MB)`
                              : isRemix
                                ? en
                                  ? `Choose up to ${TEMPLATE_PHOTOS_MAX} photos`
                                  : `Выбрать до ${TEMPLATE_PHOTOS_MAX} фото`
                                : en
                                  ? "Choose main photo"
                                  : "Выбрать основное фото"}
                          </span>
                        </button>
                      </div>

                      {(!isRemix ||
                        selected.niche === "real_estate" ||
                        selected.slug === "beauty-before-after-scenes") && (
                        <div>
                          <label className="block text-[12.5px] font-medium text-foreground">
                            {selected.slug === "beauty-before-after-scenes"
                              ? en
                                ? "After photo (the first photo is before)"
                                : "Фото после (первое фото - до)"
                              : isRemix
                                ? en
                                  ? "Floor plan (optional)"
                                  : "Планировка (необязательно)"
                                : selected.niche === "real_estate"
                                  ? en
                                    ? "Floor plan or extra photo (optional)"
                                    : "Планировка или второе фото (необязательно)"
                                  : en
                                    ? "Extra angle photo (optional)"
                                    : "Дополнительный ракурс (необязательно)"}
                          </label>
                          <input
                            ref={floorplanInputRef}
                            type="file"
                            accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                            onChange={(e) => setFloorplanFile(e.target.files?.[0] ?? null)}
                            className="hidden"
                          />
                          <button
                            type="button"
                            onClick={() => floorplanInputRef.current?.click()}
                            className="mt-1.5 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-[var(--pill)] px-3 py-2 text-[12.5px] font-medium text-foreground transition-colors hover:bg-muted"
                          >
                            <ImageIcon className="size-4 shrink-0" />
                            <span className="truncate">
                              {floorplanFile
                                ? `${floorplanFile.name} (${(floorplanFile.size / 1024 / 1024).toFixed(1)} MB)`
                                : selected.slug === "beauty-before-after-scenes"
                                  ? en
                                    ? "Attach after photo"
                                    : "Прикрепить фото после"
                                  : isRemix
                                    ? en
                                      ? "Attach floor plan"
                                      : "Прикрепить планировку"
                                    : en
                                      ? "Attach floor plan or extra photo"
                                      : "Прикрепить планировку или фото"}
                            </span>
                          </button>
                        </div>
                      )}

                      {showInteriorToggle && (
                        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-card p-3">
                          <input
                            type="checkbox"
                            checked={interiorTransform}
                            onChange={(e) => setInteriorTransform(e.target.checked)}
                            className="mt-0.5 size-4 accent-foreground"
                          />
                          <span className="text-[12.5px] leading-snug text-foreground">
                            {en
                              ? "Transform unfinished apartment into a finished designed interior"
                              : "Превратить квартиру без отделки в готовый интерьер с дизайном"}
                            {isRemix && (
                              <span className="mt-1 block text-[11.5px] text-muted-foreground">
                                {en
                                  ? "The first two photos get a before and after transition. Included in the price."
                                  : "Первые два фото получат переход до и после. Входит в цену."}
                              </span>
                            )}
                          </span>
                        </label>
                      )}
                    </div>
                  )}

                  {canKeepOriginal && (
                    <div>
                      <label className="block text-[12.5px] font-medium text-foreground">
                        {en ? "Sound" : "Звук"}
                      </label>
                      <select
                        data-testid="template-voice-mode"
                        value={voiceMode}
                        onChange={(e) =>
                          setVoiceMode(e.target.value === "original" ? "original" : "tts")
                        }
                        className="mt-1.5 w-full rounded-xl border border-border bg-card px-3 py-2 text-[13px] text-foreground focus:outline-none focus:ring-1 focus:ring-foreground"
                      >
                        <option value="tts">
                          {en
                            ? "Voice over my text (no lip sync)"
                            : "Озвучить мой текст (без синхрона губ)"}
                        </option>
                        <option value="original">
                          {en ? "Keep the sound of the video" : "Оставить звук видео"}
                        </option>
                      </select>
                    </div>
                  )}

                  {/* Выбор голоса */}
                  {!(canKeepOriginal && voiceMode === "original") && (
                    <div>
                      <label className="flex items-center gap-1.5 text-[12.5px] font-medium text-foreground">
                        <Mic className="size-3.5" aria-hidden="true" />
                        <span>{en ? "Voice for narration" : "Голос озвучки"}</span>
                      </label>
                      <select
                        value={voiceId}
                        onChange={(e) => setVoiceId(e.target.value)}
                        className="mt-1.5 w-full rounded-xl border border-border bg-card px-3 py-2 text-[13px] text-foreground focus:outline-none focus:ring-1 focus:ring-foreground"
                      >
                        {OKI_VOICES.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.name[lang]} - {v.hint[lang]}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Слоты шаблона */}
                  {selected.slotFields.map((field) => (
                    <div key={field.key}>
                      <label className="block text-[12.5px] font-medium text-foreground">
                        {field.label[lang]}
                      </label>
                      <input
                        type="text"
                        value={slotInputs[field.key] ?? ""}
                        onChange={(e) =>
                          setSlotInputs((prev) => ({
                            ...prev,
                            [field.key]: e.target.value,
                          }))
                        }
                        placeholder={field.placeholder[lang]}
                        maxLength={field.maxLength ?? 160}
                        className="mt-1.5 w-full rounded-xl border border-border bg-card px-3 py-2 text-[13px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-foreground"
                      />
                    </div>
                  ))}
                </div>

                {/* Правая колонка: текст озвучки и запуск */}
                <div className="flex flex-col">
                  {isRemix && (
                    <div className="mb-3.5">
                      <label className="block text-[12.5px] font-medium text-foreground">
                        {selected.niche === "real_estate" && showPhotoControls
                          ? en
                            ? "Property description"
                            : "Описание объекта"
                          : en
                            ? "Topic description"
                            : "Описание темы"}
                      </label>
                      <textarea
                        data-testid="template-object-description"
                        value={objectDescription}
                        onChange={(e) => setObjectDescription(e.target.value)}
                        maxLength={TEMPLATE_DESCRIPTION_MAX}
                        rows={4}
                        placeholder={
                          en
                            ? "Paste the listing or key facts. If the script below is empty, we will write it from this."
                            : "Вставь текст объявления или главные факты. Если текст ниже пустой, соберём его из описания."
                        }
                        className="mt-1.5 w-full resize-none rounded-xl border border-border bg-card px-3 py-2 text-[13px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-foreground"
                      />
                    </div>
                  )}
                  <label className="block text-[12.5px] font-medium text-foreground">
                    {selectedFormat === "object_scenes" && !isRemix
                      ? en
                        ? "Object description & voiceover text"
                        : "Описание объекта и текст озвучки"
                      : en
                        ? "Short script for voiceover & subtitles"
                        : "Короткий текст для озвучки и субтитров"}
                  </label>
                  <textarea
                    value={scriptText}
                    maxLength={isRemix ? TEMPLATE_SCRIPT_MAX : 4000}
                    onChange={(e) => setScriptText(e.target.value)}
                    rows={6}
                    placeholder={
                      selectedFormat === "object_scenes" && !isRemix
                        ? en
                          ? "Describe the property or product highlights - voiceover and clean captions will be synced automatically."
                          : "Опиши главные плюсы объекта или продукта - озвучка с правильными ударениями и чистые субтитры подставятся автоматически."
                        : en
                          ? "Paste your short script - Russian stress marks are placed automatically for voiceover while subtitles stay clean."
                          : "Вставь короткий текст ролика - ударения для русской озвучки ставятся автоматически, а субтитры остаются чистыми."
                    }
                    className="mt-1.5 flex-1 resize-none rounded-xl border border-border bg-card px-3 py-2 text-[13px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-foreground"
                  />
                  <p className="mt-1.5 text-[11.5px] text-muted-foreground">
                    {en
                      ? "Voiceover stress placement runs automatically; subtitles stay clean without accent marks."
                      : "Ударения для русской озвучки ставятся автоматически, а субтитры на видео остаются чистыми."}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[12px] text-muted-foreground">
                      {en
                        ? `Cost: ${selected.credits} credits`
                        : `Стоимость: ${selected.credits} кредитов`}
                    </span>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleSubmit()}
                      className="inline-flex items-center gap-2 rounded-xl bg-foreground px-4 py-2 text-[13px] font-medium text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {submitting ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <Film className="size-4" />
                      )}
                      <span>
                        {submitting
                          ? en
                            ? "Starting..."
                            : "Запускаем..."
                          : en
                            ? "Assemble reel"
                            : "Собрать ролик"}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* История сборок */}
          <div className="mt-5">
            <div className="flex items-center justify-between">
              <h3 className="text-[13.5px] font-semibold text-foreground">
                {en ? "Recent template renders" : "Последние сборки по шаблонам"}
              </h3>
              {loadingList && <Loader2 className="size-3.5 animate-spin text-muted-foreground" />}
            </div>

            {renders.length === 0 && !loadingList ? (
              <p className="mt-2 text-[12.5px] text-muted-foreground">
                {en
                  ? "No renders yet - pick a template above to assemble your first reel."
                  : "Пока сборок нет - выбери шаблон выше, чтобы собрать свой первый ролик."}
              </p>
            ) : (
              <div className="mt-2.5 space-y-2">
                {renders.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background px-3.5 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-[13px] font-medium text-foreground">
                          {item.template_name}
                        </span>
                        <span className="rounded-full bg-[var(--pill)] px-2 py-0.5 text-[11px] font-medium text-foreground">
                          {statusLabel(item)}
                        </span>
                        {item.duration_sec ? (
                          <span className="text-[11.5px] text-muted-foreground">
                            {Math.round(item.duration_sec)} {en ? "s" : "с"}
                          </span>
                        ) : null}
                      </div>
                      {item.error && (
                        <p className="mt-1 truncate text-[12px] text-muted-foreground">
                          {item.error}
                        </p>
                      )}
                    </div>

                    {item.status === "ready" && item.download_url ? (
                      <a
                        href={item.download_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-xl bg-foreground px-3 py-1.5 text-[12px] font-medium text-background transition-opacity hover:opacity-90"
                      >
                        <Download className="size-3.5" />
                        <span>{en ? "Download MP4" : "Скачать MP4"}</span>
                      </a>
                    ) : item.status === "generating_video" ||
                      item.status === "queued" ||
                      item.status === "processing" ? (
                      <Loader2 className="size-4 animate-spin text-muted-foreground" />
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {watching?.previewVideoUrl && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="template-sample-dialog"
          onClick={() => setWatching(null)}
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/85 p-3"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-full w-full max-w-[380px] flex-col gap-2.5"
          >
            <div className="flex items-center justify-between gap-2 text-white">
              <span className="min-w-0 truncate text-[13px] font-medium">
                {watching.title[lang]}
              </span>
              <button
                type="button"
                onClick={() => setWatching(null)}
                aria-label={en ? "Close" : "Закрыть"}
                className="rounded-full bg-white/10 p-1.5"
              >
                <X className="size-4" />
              </button>
            </div>
            <video
              src={versionedPreview(watching.previewVideoUrl)}
              poster={versionedPreview(watching.posterUrl)}
              controls
              autoPlay
              playsInline
              className="mx-auto max-h-[70dvh] w-auto max-w-full rounded-xl bg-black"
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] text-white/80">
                {watching.previewKind === "teaser"
                  ? en
                    ? "Short teaser. "
                    : "Короткий тизер. "
                  : ""}
                {en
                  ? `${watching.credits} credits per reel`
                  : `${watching.credits} кредитов за ролик`}
              </span>
              <button
                type="button"
                onClick={() => {
                  const t = watching;
                  setWatching(null);
                  handleSelectTemplate(t, true);
                }}
                className="shrink-0 rounded-xl bg-white px-3 py-2 text-[12.5px] font-medium text-black"
              >
                {en ? "Make a remix" : "Сделать ремикс"}
              </button>
            </div>
          </div>
        </div>
      )}

      {builderOpen && (
        <ReferenceTemplateBuilderModal
          lang={lang}
          scope={builderOpen.scope}
          editingTemplate={builderOpen.editing ?? null}
          onClose={() => setBuilderOpen(null)}
          onSaved={() => {
            setBuilderOpen(null);
            void fetchCatalog();
          }}
        />
      )}
    </section>
  );
}
