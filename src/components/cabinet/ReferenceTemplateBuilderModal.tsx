import { templateFetch } from "@/lib/video-templates/client-fetch";
import { useRef, useState } from "react";
import { Film, Loader2, Plus, Sparkles, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { extractReferenceKeyframesFromFile } from "@/lib/video-templates/browser-keyframes";
import type {
  DynamicVideoTemplate,
  ReferenceAnalysisDraft,
  TemplateInputField,
  TemplateMode,
  TemplateScope,
} from "@/lib/video-templates/dynamic";

interface ReferenceTemplateBuilderModalProps {
  lang: "ru" | "en";
  scope: TemplateScope;
  editingTemplate?: DynamicVideoTemplate | null;
  onClose: () => void;
  onSaved: (template: DynamicVideoTemplate) => void;
}

export function ReferenceTemplateBuilderModal({
  lang,
  scope,
  editingTemplate,
  onClose,
  onSaved,
}: ReferenceTemplateBuilderModalProps) {
  const en = lang === "en";
  const isGlobal = scope === "global";

  const [step, setStep] = useState<"upload" | "review">(editingTemplate ? "review" : "upload");
  const [refFile, setRefFile] = useState<File | null>(null);
  const [refUrl, setRefUrl] = useState(editingTemplate?.source_video_url ?? "");
  const [hint, setHint] = useState("");
  const [preferredMode, setPreferredMode] = useState<"auto" | TemplateMode>("auto");
  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [draft, setDraft] = useState<ReferenceAnalysisDraft | null>(() => {
    if (!editingTemplate) return null;
    return {
      slug: editingTemplate.slug,
      title_ru: editingTemplate.title_ru,
      title_en: editingTemplate.title_en,
      description_ru: editingTemplate.description_ru,
      description_en: editingTemplate.description_en,
      category: editingTemplate.category || "viral",
      mode: editingTemplate.mode,
      credits_cost: editingTemplate.credits_cost,
      ai_prompt_template: editingTemplate.ai_prompt_template ?? "",
      input_schema_json: editingTemplate.input_schema_json ?? [],
      visual_blueprint_json: editingTemplate.visual_blueprint_json as ReferenceAnalysisDraft["visual_blueprint_json"],
      spec_json: editingTemplate.spec_json,
      preview_url: editingTemplate.preview_url,
      source_video_url: editingTemplate.source_video_url,
      reference_keyframes_json: editingTemplate.reference_keyframes_json ?? [],
    };
  });

  const handleAnalyze = async () => {
    if (!refFile && !refUrl.trim()) {
      toast.error(en ? "Upload a reference video or paste a direct link" : "Загрузи референсное видео или вставь прямую ссылку");
      return;
    }

    setAnalyzing(true);
    try {
      let sourceVideoPath: string | null = null;
      let metadata = { duration_sec: 10, width: 1080, height: 1920, fps: 30 };
      let previewDataUrl: string | null = null;
      let keyframes: Array<{ time_sec: number; data_url: string }> = [];

      if (refFile) {
        try {
          const extracted = await extractReferenceKeyframesFromFile(refFile, 6);
          metadata = extracted.metadata;
          previewDataUrl = extracted.preview_data_url;
          keyframes = extracted.keyframes;
        } catch {
          // Если браузер не декодировал кодек - продолжаем с базовыми метаданными
        }

        const upRes = await templateFetch("/api/video-templates/upload-url", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fileName: refFile.name, kind: "video" }),
        });
        const upData = (await upRes.json()) as { ok?: boolean; objectPath?: string; uploadUrl?: string };
        if (upRes.ok && upData.ok && upData.uploadUrl && upData.objectPath) {
          const putRes = await fetch(upData.uploadUrl, {
            method: "PUT",
            headers: { "Content-Type": refFile.type || "video/mp4" },
            body: refFile,
          });
          if (putRes.ok) {
            sourceVideoPath = upData.objectPath;
          }
        }
      }

      const anRes = await templateFetch("/api/video-templates/analyze-reference", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source_video_path: sourceVideoPath,
          source_video_url: refUrl.trim() || null,
          preview_data_url: previewDataUrl,
          keyframes,
          metadata,
          hint: hint.trim(),
          preferred_mode: preferredMode,
        }),
      });
      const anData = (await anRes.json()) as { ok?: boolean; draft?: ReferenceAnalysisDraft; error?: string };
      if (!anRes.ok || !anData.ok || !anData.draft) {
        throw new Error(anData.error || (en ? "Reference analysis failed" : "Не получилось разобрать референс"));
      }

      setDraft(anData.draft);
      setStep("review");
      toast.success(en ? "Reference analyzed - review and save" : "Референс разобран - проверь параметры и сохрани");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : en ? "Analysis failed" : "Ошибка разбора видео");
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSave = async (publishNow: boolean) => {
    if (!draft) return;
    if (!draft.title_ru.trim()) {
      toast.error(en ? "Enter a template title" : "Укажи название шаблона");
      return;
    }

    setSaving(true);
    try {
      const isEdit = Boolean(editingTemplate);
      const method = isEdit ? "PATCH" : "POST";
      const payload = isEdit
        ? {
            id: editingTemplate!.id,
            title_ru: draft.title_ru.trim(),
            title_en: (draft.title_en || draft.title_ru).trim(),
            description_ru: draft.description_ru.trim(),
            description_en: (draft.description_en || draft.description_ru).trim(),
            mode: draft.mode,
            credits_cost: Number(draft.credits_cost) || 15,
            ai_prompt_template: draft.ai_prompt_template,
            input_schema_json: draft.input_schema_json,
            visual_blueprint_json: draft.visual_blueprint_json,
            spec_json: draft.spec_json,
            preview_url: draft.preview_url,
            ...(isGlobal ? { is_published: publishNow } : {}),
          }
        : {
            scope,
            slug: draft.slug,
            title_ru: draft.title_ru.trim(),
            title_en: (draft.title_en || draft.title_ru).trim(),
            description_ru: draft.description_ru.trim(),
            description_en: (draft.description_en || draft.description_ru).trim(),
            category: draft.category || "viral",
            mode: draft.mode,
            credits_cost: Number(draft.credits_cost) || 15,
            ai_prompt_template: draft.ai_prompt_template,
            input_schema_json: draft.input_schema_json,
            visual_blueprint_json: draft.visual_blueprint_json,
            spec_json: draft.spec_json,
            preview_url: draft.preview_url,
            source_video_url: draft.source_video_url,
            reference_keyframes_json: draft.reference_keyframes_json,
            is_published: isGlobal ? publishNow : true,
          };

      const res = await templateFetch("/api/video-templates/catalog", {
        method,
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { ok?: boolean; template?: DynamicVideoTemplate; error?: string };
      if (!res.ok || !data.ok || !data.template) {
        throw new Error(data.error || (en ? "Failed to save template" : "Не получилось сохранить шаблон"));
      }

      toast.success(
        isGlobal
          ? publishNow
            ? en
              ? "Template published for all users"
              : "Шаблон опубликован для всех пользователей"
            : en
              ? "Template saved as hidden draft"
              : "Шаблон сохранён скрытым"
          : en
            ? "Saved to your personal templates"
            : "Шаблон сохранён в «Мои шаблоны»",
      );
      onSaved(data.template);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : en ? "Save error" : "Ошибка сохранения");
    } finally {
      setSaving(false);
    }
  };

  const addInputField = () => {
    if (!draft) return;
    const nextIdx = draft.input_schema_json.length + 1;
    const nextField: TemplateInputField = {
      key: `field_${nextIdx}`,
      type: "text",
      label_ru: "Дополнительный текст",
      label_en: "Extra text",
      placeholder_ru: "Введи текст...",
      placeholder_en: "Enter text...",
      default_ru: "",
      default_en: "",
      required: false,
      max_length: 140,
    };
    setDraft({ ...draft, input_schema_json: [...draft.input_schema_json, nextField] });
  };

  const removeInputField = (idx: number) => {
    if (!draft) return;
    setDraft({
      ...draft,
      input_schema_json: draft.input_schema_json.filter((_, i) => i !== idx),
    });
  };

  const updateInputField = (idx: number, patch: Partial<TemplateInputField>) => {
    if (!draft) return;
    setDraft({
      ...draft,
      input_schema_json: draft.input_schema_json.map((f, i) => (i === idx ? { ...f, ...patch } : f)),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-[var(--pill)] px-2.5 py-0.5 text-[11px] font-medium text-foreground">
              <Sparkles className="size-3" aria-hidden="true" />
              <span>
                {isGlobal
                  ? en
                    ? "Admin template from reference"
                    : "Общий шаблон из референса"
                  : en
                    ? "My template from reference"
                    : "Мой шаблон из референса"}
              </span>
            </div>
            <h3 className="mt-2 text-[17px] font-semibold text-foreground">
              {editingTemplate
                ? en
                  ? "Edit template"
                  : "Редактирование шаблона"
                : step === "upload"
                  ? en
                    ? "Upload a reference video"
                    : "Загрузи референсное видео"
                  : en
                    ? "Check template settings"
                    : "Проверь параметры шаблона"}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-border bg-[var(--pill)] p-1.5 text-foreground hover:bg-muted"
            aria-label={en ? "Close" : "Закрыть"}
          >
            <X className="size-4" />
          </button>
        </div>

        {step === "upload" ? (
          <div className="mt-4 space-y-4">
            <p className="text-[13px] text-muted-foreground">
              {en
                ? "Upload an MP4/MOV reference or paste a direct video link. We extract framing, lighting, cut timings, camera motion and caption style 1-to-1."
                : "Загрузи ролик-пример (MP4/MOV) или вставь прямую ссылку. Мы снимем композицию, свет, тайминги склеек, движение камеры и стиль титров 1-в-1."}
            </p>

            <div>
              <input
                ref={fileRef}
                type="file"
                accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
                className="hidden"
                onChange={(e) => setRefFile(e.target.files?.[0] ?? null)}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-background px-4 py-4 text-[13px] font-medium text-foreground transition-colors hover:bg-[var(--pill)]"
              >
                <Upload className="size-4" />
                <span className="truncate">
                  {refFile
                    ? refFile.name
                    : en
                      ? "Choose reference video (MP4 / MOV)"
                      : "Выбрать видео-референс (MP4 / MOV)"}
                </span>
              </button>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-foreground">
                {en ? "Or direct video URL (optional)" : "Или прямая ссылка на видео (необязательно)"}
              </label>
              <input
                type="url"
                value={refUrl}
                onChange={(e) => setRefUrl(e.target.value)}
                placeholder="https://..."
                className="mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-2 text-[13px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-foreground"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-[12px] font-medium text-foreground">
                  {en ? "How users will fill it" : "Что будет загружать пользователь"}
                </label>
                <select
                  value={preferredMode}
                  onChange={(e) => setPreferredMode(e.target.value as "auto" | TemplateMode)}
                  className="mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-2 text-[13px] text-foreground focus:outline-none focus:ring-1 focus:ring-foreground"
                >
                  <option value="auto">{en ? "Detect automatically" : "Определить автоматически"}</option>
                  <option value="photo_to_video_montage">{en ? "From user photo" : "По фото пользователя"}</option>
                  <option value="video_montage">{en ? "From user video" : "По видео пользователя"}</option>
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-foreground">
                  {en ? "Note about style (optional)" : "Пояснение к стилю (необязательно)"}
                </label>
                <input
                  type="text"
                  value={hint}
                  onChange={(e) => setHint(e.target.value)}
                  placeholder={en ? "e.g. night car scene, bold subtitles" : "Например: ночной город, крупные титры"}
                  maxLength={300}
                  className="mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-2 text-[13px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-foreground"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-border bg-[var(--pill)] px-4 py-2 text-[13px] font-medium text-foreground hover:bg-muted"
              >
                {en ? "Cancel" : "Отмена"}
              </button>
              <button
                type="button"
                disabled={analyzing || (!refFile && !refUrl.trim())}
                onClick={() => void handleAnalyze()}
                className="inline-flex items-center gap-2 rounded-xl bg-foreground px-4 py-2 text-[13px] font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {analyzing ? <Loader2 className="size-4 animate-spin" /> : <Film className="size-4" />}
                <span>{analyzing ? (en ? "Analyzing..." : "Разбираем видео...") : en ? "Analyze reference" : "Разобрать референс"}</span>
              </button>
            </div>
          </div>
        ) : draft ? (
          <div className="mt-4 space-y-4">
            {draft.preview_url && (
              <div className="flex items-center gap-3 rounded-xl border border-border bg-background p-3">
                <img
                  src={draft.preview_url}
                  alt={draft.title_ru}
                  className="h-20 w-12 rounded-lg object-cover border border-border"
                />
                <div className="min-w-0 text-[12px] text-muted-foreground">
                  <div className="font-medium text-foreground">
                    {en ? "Visual blueprint extracted" : "Кадры, свет и тайминги референса сняты"}
                  </div>
                  <div className="mt-0.5">
                    {en ? "Scenes:" : "Сцен:"} {draft.spec_json.scenes.length} ·{" "}
                    {en ? "Captions:" : "Титры:"} {draft.spec_json.captions.font.size_px}px
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-[12px] font-medium text-foreground">
                  {en ? "Title (Russian)" : "Название шаблона"}
                </label>
                <input
                  type="text"
                  value={draft.title_ru}
                  onChange={(e) => setDraft({ ...draft, title_ru: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-[13px] text-foreground"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-foreground">
                  {en ? "Title (English)" : "Название (англ.)"}
                </label>
                <input
                  type="text"
                  value={draft.title_en}
                  onChange={(e) => setDraft({ ...draft, title_en: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-[13px] text-foreground"
                />
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-foreground">
                {en ? "Description" : "Описание для карточки"}
              </label>
              <textarea
                rows={2}
                value={draft.description_ru}
                onChange={(e) => setDraft({ ...draft, description_ru: e.target.value })}
                className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-[13px] text-foreground"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-[12px] font-medium text-foreground">
                  {en ? "Generation type" : "Формат генерации"}
                </label>
                <select
                  value={draft.mode}
                  onChange={(e) => setDraft({ ...draft, mode: e.target.value as TemplateMode })}
                  className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-[13px] text-foreground"
                >
                  <option value="photo_to_video_montage">{en ? "From photo" : "По фото"}</option>
                  <option value="video_montage">{en ? "From video" : "По видео"}</option>
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-foreground">
                  {en ? "Cost (credits)" : "Стоимость (кредитов)"}
                </label>
                <input
                  type="number"
                  min={5}
                  max={200}
                  value={draft.credits_cost}
                  disabled={!isGlobal}
                  onChange={(e) => setDraft({ ...draft, credits_cost: Math.max(5, Number(e.target.value) || 15) })}
                  className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-[13px] text-foreground disabled:opacity-60"
                />
              </div>
            </div>

            {draft.mode === "photo_to_video_montage" && (
              <div>
                <label className="block text-[12px] font-medium text-foreground">
                  {en ? "Scene reproduction script" : "Сценарий оживления фото (1-в-1 по референсу)"}
                </label>
                <textarea
                  rows={3}
                  value={draft.ai_prompt_template}
                  onChange={(e) => setDraft({ ...draft, ai_prompt_template: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-[12.5px] text-foreground"
                />
              </div>
            )}

            <div className="rounded-xl border border-border bg-background p-3">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-medium text-foreground">
                  {en ? "Extra text fields for user" : "Дополнительные текстовые поля"}
                </span>
                <button
                  type="button"
                  onClick={addInputField}
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-[var(--pill)] px-2.5 py-1 text-[11.5px] font-medium text-foreground hover:bg-muted"
                >
                  <Plus className="size-3" />
                  <span>{en ? "Add field" : "Добавить поле"}</span>
                </button>
              </div>
              {draft.input_schema_json.length === 0 ? (
                <p className="mt-2 text-[12px] text-muted-foreground">
                  {en ? "Only media upload and main caption text." : "Только загрузка фото/видео и основной текст ролика."}
                </p>
              ) : (
                <div className="mt-2.5 space-y-2">
                  {draft.input_schema_json.map((field, idx) => (
                    <div key={idx} className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={field.label_ru}
                        onChange={(e) => updateInputField(idx, { label_ru: e.target.value, label_en: e.target.value })}
                        placeholder={en ? "Field label" : "Название поля"}
                        className="min-w-0 flex-1 rounded-lg border border-border bg-card px-2.5 py-1.5 text-[12px] text-foreground"
                      />
                      <input
                        type="text"
                        value={field.placeholder_ru}
                        onChange={(e) =>
                          updateInputField(idx, { placeholder_ru: e.target.value, placeholder_en: e.target.value })
                        }
                        placeholder={en ? "Placeholder" : "Подсказка"}
                        className="min-w-0 flex-1 rounded-lg border border-border bg-card px-2.5 py-1.5 text-[12px] text-foreground"
                      />
                      <button
                        type="button"
                        onClick={() => removeInputField(idx)}
                        className="rounded-lg border border-border bg-[var(--pill)] p-1.5 text-foreground hover:bg-muted"
                        aria-label={en ? "Remove" : "Удалить"}
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              {!editingTemplate ? (
                <button
                  type="button"
                  onClick={() => setStep("upload")}
                  className="rounded-xl border border-border bg-[var(--pill)] px-3.5 py-2 text-[12.5px] font-medium text-foreground hover:bg-muted"
                >
                  {en ? "Back" : "Назад"}
                </button>
              ) : (
                <span />
              )}

              <div className="flex flex-wrap items-center gap-2">
                {isGlobal && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSave(false)}
                    className={cn(
                      "rounded-xl border border-border bg-[var(--pill)] px-3.5 py-2 text-[13px] font-medium text-foreground hover:bg-muted disabled:opacity-50",
                    )}
                  >
                    {en ? "Save hidden" : "Сохранить скрытым"}
                  </button>
                )}
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave(true)}
                  className="inline-flex items-center gap-2 rounded-xl bg-foreground px-4 py-2 text-[13px] font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  {saving && <Loader2 className="size-4 animate-spin" />}
                  <span>
                    {isGlobal
                      ? en
                        ? "Publish for all"
                        : "Опубликовать для всех"
                      : en
                        ? "Save to my templates"
                        : "Сохранить в мои шаблоны"}
                  </span>
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
