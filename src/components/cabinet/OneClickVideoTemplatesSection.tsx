import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, Eye, EyeOff, Film, Image as ImageIcon, Loader2, Pencil, Plus, Sparkles, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { updateLiveCredits } from "@/lib/oki-chat-activity";
import { VIDEO_TEMPLATE_CATALOG } from "@/lib/video-templates/catalog";
import {
  dynamicRowToUnifiedEntry,
  mergeCatalogWithDynamicTemplates,
  type DynamicVideoTemplate,
  type TemplateScope,
  type UnifiedTemplateEntry,
} from "@/lib/video-templates/dynamic";
import { ReferenceTemplateBuilderModal } from "./ReferenceTemplateBuilderModal";

interface RenderHistoryItem {
  id: string;
  template_id: string;
  template_name: string;
  status: "generating_video" | "queued" | "processing" | "ready" | "failed";
  mode?: "video_montage" | "photo_to_video_montage";
  script_text: string;
  duration_sec: number | null;
  credits_charged: number;
  credits_refunded: boolean;
  generated_content_id?: string | null;
  error: string | null;
  download_url: string | null;
  created_at: string;
}

interface OneClickVideoTemplatesSectionProps {
  lang: "ru" | "en";
}

type SectionTab = "global" | "mine" | "admin";

export function OneClickVideoTemplatesSection({ lang }: OneClickVideoTemplatesSectionProps) {
  const en = lang === "en";
  const [activeTab, setActiveTab] = useState<SectionTab>("global");
  const [isAdmin, setIsAdmin] = useState(false);
  const [globalDynamic, setGlobalDynamic] = useState<DynamicVideoTemplate[]>([]);
  const [userDynamic, setUserDynamic] = useState<DynamicVideoTemplate[]>([]);
  const [adminGlobalAll, setAdminGlobalAll] = useState<DynamicVideoTemplate[]>([]);

  const [selectedId, setSelectedId] = useState<string>(VIDEO_TEMPLATE_CATALOG[0]!.id);
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [scriptText, setScriptText] = useState("");
  const [slotInputs, setSlotInputs] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [renders, setRenders] = useState<RenderHistoryItem[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [builderOpen, setBuilderOpen] = useState<{ scope: TemplateScope; editing?: DynamicVideoTemplate | null } | null>(
    null,
  );

  const globalTemplates = useMemo(
    () => mergeCatalogWithDynamicTemplates(VIDEO_TEMPLATE_CATALOG, globalDynamic),
    [globalDynamic],
  );
  const userTemplates = useMemo(() => userDynamic.map(dynamicRowToUnifiedEntry), [userDynamic]);

  const visibleTemplates = activeTab === "mine" ? userTemplates : globalTemplates;
  const allSelectable = useMemo(() => [...userTemplates, ...globalTemplates], [userTemplates, globalTemplates]);

  const selected: UnifiedTemplateEntry | undefined =
    visibleTemplates.find((t) => t.id === selectedId) ??
    allSelectable.find((t) => t.id === selectedId) ??
    visibleTemplates[0] ??
    globalTemplates[0];

  const fetchCatalog = useCallback(async () => {
    try {
      const res = await fetch("/api/video-templates/catalog", { credentials: "include" });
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
        setAdminGlobalAll(Array.isArray(data.adminGlobalTemplates) ? data.adminGlobalTemplates : []);
      }
    } catch {
      // Встроенный каталог остаётся доступен даже при временной ошибке сети
    }
  }, []);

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
    void fetchCatalog();
    void fetchRenders();
  }, [fetchCatalog, fetchRenders]);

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
      const res = await fetch("/api/video-templates/catalog", {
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
      toast.error(err instanceof Error ? err.message : en ? "Update failed" : "Не получилось обновить шаблон");
    }
  };

  const handleDeleteTemplate = async (tpl: DynamicVideoTemplate) => {
    try {
      const res = await fetch(`/api/video-templates/catalog?id=${encodeURIComponent(tpl.id)}`, {
        method: "DELETE",
        credentials: "include",
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error || "Ошибка удаления");
      toast.success(en ? "Template deleted" : "Шаблон удалён");
      await fetchCatalog();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : en ? "Delete failed" : "Не получилось удалить шаблон");
    }
  };

  const handleSubmit = async () => {
    if (!selected) return;
    const isPhotoMode = selected.mode === "photo_to_video_montage";

    if (!mediaFile) {
      toast.error(
        isPhotoMode
          ? en
            ? "Upload your photo first"
            : "Сначала загрузи своё фото"
          : en
            ? "Upload your source video first"
            : "Сначала загрузи исходное видео",
      );
      return;
    }

    const cleanScript = scriptText.trim();
    if (!isPhotoMode && !cleanScript) {
      toast.error(en ? "Enter the script text for captions" : "Введи текст ролика для субтитров");
      return;
    }

    setSubmitting(true);
    try {
      const uploadKind = isPhotoMode ? "image" : "video";
      const upRes = await fetch("/api/video-templates/upload-url", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileName: mediaFile.name, kind: uploadKind }),
      });
      const upData = (await upRes.json()) as { ok?: boolean; objectPath?: string; uploadUrl?: string; error?: string };
      if (!upRes.ok || !upData.ok || !upData.uploadUrl || !upData.objectPath) {
        throw new Error(upData.error || (en ? "Could not prepare upload" : "Не получилось подготовить загрузку файла"));
      }

      const putRes = await fetch(upData.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": mediaFile.type || (isPhotoMode ? "image/jpeg" : "video/mp4") },
        body: mediaFile,
      });
      if (!putRes.ok) {
        throw new Error(en ? "File upload failed" : "Не получилось загрузить файл");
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
          template_id: selected.slug,
          ...(isPhotoMode
            ? { source_photo_path: upData.objectPath }
            : { source_video_path: upData.objectPath }),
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
        isPhotoMode
          ? en
            ? "Photo animation started - finished video will appear here and in My Content"
            : "Оживление фото запущено - готовый ролик появится здесь и в «Моём контенте»"
          : en
            ? "Added to render queue - finished video will appear here and in My Content"
            : "Ролик поставлен в очередь - готовый файл появится здесь и в «Моём контенте»",
      );
      setMediaFile(null);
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
    if (item.status === "generating_video") return en ? "Animating photo..." : "Оживляем фото...";
    if (item.status === "queued") return en ? "In queue" : "В очереди монтажа";
    if (item.status === "processing") return en ? "Rendering..." : "Собирается...";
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

  const isPhotoSelected = selected?.mode === "photo_to_video_montage";

  return (
    <section
      data-testid="one-click-video-templates"
      className="mb-8 min-w-0 overflow-x-hidden rounded-2xl border border-border bg-card p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-[var(--pill)] px-2.5 py-0.5 text-[11.5px] font-medium text-foreground">
            <Sparkles className="size-3" aria-hidden="true" />
            <span>{en ? "1-click video edit" : "Монтаж в 1 клик"}</span>
          </div>
          <h2 className="mt-2 text-[18px] font-semibold tracking-tight text-foreground">
            {en ? "1-click video templates" : "Видео-шаблоны в 1 клик"}
          </h2>
          <p className="mt-1 text-[13px] text-muted-foreground">
            {en
              ? "Pick a template or upload your own reference video - substitute your photo or video and get a ready 9:16 reel in My Content."
              : "Выбери готовый шаблон или загрузи свой референс - подставь фото или видео, и готовый ролик 9:16 сам появится в «Моём контенте»."}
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

      {/* Вкладки каталога */}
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
          {en ? "All templates" : "Общие шаблоны"} ({globalTemplates.length})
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

      {/* Админская вкладка управления общими динамическими шаблонами */}
      {activeTab === "admin" && isAdmin ? (
        <div className="mt-4 space-y-2.5">
          {adminGlobalAll.length === 0 ? (
            <div className="rounded-xl border border-border bg-background p-4 text-[13px] text-muted-foreground">
              {en
                ? "No dynamic global templates yet. Click «Add global template» to analyze a reference video."
                : "Пока нет динамических шаблонов. Нажми «Добавить шаблон из референса», чтобы разобрать видео-пример и опубликовать в 1 клик."}
            </div>
          ) : (
            adminGlobalAll.map((tpl) => (
              <div
                key={tpl.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background p-3.5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  {tpl.preview_url ? (
                    <img
                      src={tpl.preview_url}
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
                      <span className="truncate text-[13.5px] font-semibold text-foreground">{tpl.title_ru}</span>
                      <span className="rounded-full bg-[var(--pill)] px-2 py-0.5 text-[10.5px] font-medium text-foreground">
                        {tpl.mode === "photo_to_video_montage"
                          ? en
                            ? "From photo"
                            : "По фото"
                          : en
                            ? "From video"
                            : "По видео"}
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
                    {tpl.is_published ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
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
            ))
          )}
        </div>
      ) : (
        <>
          {/* Сетка шаблонов (Общие или Мои) */}
          {visibleTemplates.length === 0 ? (
            <div className="mt-4 rounded-xl border border-border bg-background p-5 text-center">
              <p className="text-[13px] text-muted-foreground">
                {en
                  ? "You have no personal templates yet. Upload any reference video to clone its visual style 1-to-1."
                  : "У тебя пока нет личных шаблонов. Загрузи понравившееся видео-пример - мы разберём его 1-в-1, и ты сможешь делать ролики по нему со своим фото или видео."}
              </p>
              <button
                type="button"
                onClick={() => setBuilderOpen({ scope: "user" })}
                className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-foreground px-4 py-2 text-[13px] font-medium text-background hover:opacity-90"
              >
                <Plus className="size-4" />
                <span>{en ? "Create from reference" : "Создать шаблон из видео"}</span>
              </button>
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {visibleTemplates.map((tpl) => {
                const active = tpl.id === selected?.id;
                const rawUserTpl = tpl.source === "user" ? userDynamic.find((d) => d.id === tpl.dbId) : null;
                return (
                  <div
                    key={tpl.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      setSelectedId(tpl.id);
                      setSlotInputs({});
                      setMediaFile(null);
                      if (fileInputRef.current) fileInputRef.current.value = "";
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedId(tpl.id);
                      }
                    }}
                    className={cn(
                      "cursor-pointer rounded-xl border p-3.5 text-left transition-colors",
                      active
                        ? "border-foreground bg-[var(--pill)]"
                        : "border-border bg-background hover:bg-muted/40",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        {tpl.previewUrl && (
                          <img
                            src={tpl.previewUrl}
                            alt={tpl.title[lang]}
                            className="h-11 w-7 shrink-0 rounded-md border border-border object-cover"
                          />
                        )}
                        <span className="line-clamp-2 text-[14px] font-semibold text-foreground">
                          {tpl.title[lang]}
                        </span>
                      </div>
                      <span className="shrink-0 rounded-full border border-border bg-card px-2 py-0.5 text-[11px] font-medium text-foreground">
                        {tpl.credits} {en ? "cr." : "кр."}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded-full bg-card px-2 py-0.5 text-[11px] text-foreground border border-border">
                        {tpl.mode === "photo_to_video_montage" ? (
                          <ImageIcon className="size-3" />
                        ) : (
                          <Film className="size-3" />
                        )}
                        <span>{tpl.badge[lang]}</span>
                      </span>
                      {tpl.source === "user" && rawUserTpl && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDeleteTemplate(rawUserTpl);
                          }}
                          className="ml-auto rounded-md p-1 text-muted-foreground hover:bg-card hover:text-foreground"
                          aria-label={en ? "Delete template" : "Удалить шаблон"}
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      )}
                    </div>
                    <p className="mt-2 line-clamp-2 text-[12.5px] leading-relaxed text-muted-foreground">
                      {tpl.description[lang]}
                    </p>
                  </div>
                );
              })}
            </div>
          )}

          {/* Форма запуска сборки по выбранному шаблону */}
          {selected && (
            <div className="mt-5 grid grid-cols-1 gap-4 rounded-xl border border-border bg-background p-4 lg:grid-cols-2">
              <div className="space-y-3">
                <div>
                  <label className="block text-[12.5px] font-medium text-foreground">
                    {isPhotoSelected
                      ? en
                        ? "1. Your photo (JPG, PNG, WEBP)"
                        : "1. Твоё фото (JPG, PNG, WEBP)"
                      : en
                        ? "1. Source video (MP4, MOV, WebM)"
                        : "1. Исходное видео (MP4, MOV, WebM)"}
                  </label>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={
                      isPhotoSelected
                        ? "image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                        : "video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
                    }
                    className="hidden"
                    onChange={(e) => setMediaFile(e.target.files?.[0] ?? null)}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="mt-1.5 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-card px-4 py-3 text-[13px] font-medium text-foreground transition-colors hover:bg-[var(--pill)]"
                  >
                    <Upload className="size-4" aria-hidden="true" />
                    <span className="truncate">
                      {mediaFile
                        ? mediaFile.name
                        : isPhotoSelected
                          ? en
                            ? "Choose your photo"
                            : "Выбрать фото"
                          : en
                            ? "Choose video file"
                            : "Выбрать видеофайл"}
                    </span>
                  </button>
                </div>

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

              <div className="flex flex-col">
                <label className="block text-[12.5px] font-medium text-foreground">
                  {isPhotoSelected
                    ? en
                      ? "2. Caption / voiceover text (optional)"
                      : "2. Текст для субтитров и озвучки (необязательно)"
                    : en
                      ? "2. Script text for synced captions"
                      : "2. Текст ролика для точных субтитров"}
                </label>
                <textarea
                  value={scriptText}
                  onChange={(e) => setScriptText(e.target.value)}
                  rows={4}
                  placeholder={
                    isPhotoSelected
                      ? en
                        ? "Optional text to display as synced captions..."
                        : "Если нужны титры поверх ролика - впиши фразу сюда..."
                      : en
                        ? "Paste the exact words spoken in the video..."
                        : "Вставь текст, который ты говоришь в видео - субтитры попадут точно в слова..."
                  }
                  className="mt-1.5 w-full flex-1 resize-none rounded-xl border border-border bg-card px-3 py-2.5 text-[13px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-foreground"
                />
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[12px] text-muted-foreground">
                    {en
                      ? `Cost: ${selected.credits} credits (auto-refunded on error)`
                      : `Стоимость: ${selected.credits} кредитов (вернутся при ошибке)`}
                  </span>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleSubmit()}
                    className="inline-flex items-center gap-2 rounded-xl bg-foreground px-4 py-2 text-[13px] font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    {submitting ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Film className="size-4" aria-hidden="true" />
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
          )}
        </>
      )}

      {/* История сборок */}
      <div className="mt-5">
        <div className="flex items-center justify-between">
          <h3 className="text-[13.5px] font-semibold text-foreground">
            {en ? "Recent template renders" : "Последние сборки по шаблонам"}
          </h3>
          {loadingList && <Loader2 className="size-3.5 animate-spin text-muted-foreground" />}
        </div>

        {!loadingList && renders.length === 0 ? (
          <p className="mt-2 text-[12.5px] text-muted-foreground">
            {en
              ? "No renders yet - pick a template above to create your first 1-click reel."
              : "Пока сборок нет - выбери шаблон выше, чтобы собрать свой первый ролик в 1 клик."}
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
                    {typeof item.duration_sec === "number" && item.duration_sec > 0 && (
                      <span className="text-[11.5px] text-muted-foreground">
                        {Math.round(item.duration_sec)} {en ? "s" : "сек"}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-[12px] text-muted-foreground">
                    {item.script_text}
                  </p>
                </div>

                {item.status === "ready" && item.download_url ? (
                  <a
                    href={item.download_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-foreground px-3 py-1.5 text-[12px] font-medium text-background transition-opacity hover:opacity-90"
                  >
                    <Download className="size-3.5" aria-hidden="true" />
                    <span>{en ? "Download MP4" : "Скачать MP4"}</span>
                  </a>
                ) : item.status === "generating_video" ||
                  item.status === "queued" ||
                  item.status === "processing" ? (
                  <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" />
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>

      {builderOpen && (
        <ReferenceTemplateBuilderModal
          lang={lang}
          scope={builderOpen.scope}
          editingTemplate={builderOpen.editing ?? null}
          onClose={() => setBuilderOpen(null)}
          onSaved={(savedTpl) => {
            setBuilderOpen(null);
            setSelectedId(savedTpl.slug);
            if (savedTpl.scope === "user") setActiveTab("mine");
            void fetchCatalog();
          }}
        />
      )}
    </section>
  );
}
