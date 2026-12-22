import { useEffect, useState } from "react";
import { Loader2, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import type { GeneratedItem } from "@/lib/content.functions";
import {
  MAX_TEMPLATE_TITLE_CHARS,
  formatRemixCount,
  suggestTemplateTitle,
  type MyPublishedTemplateStatus,
} from "@/lib/community-templates";
import {
  publishCommunityTemplate,
  unpublishCommunityTemplate,
} from "@/lib/community-templates.functions";

export function CommunityTemplatePublishModal({
  item,
  existing,
  locale = "ru",
  onClose,
  onUpdated,
}: {
  item: GeneratedItem | null;
  existing: MyPublishedTemplateStatus | null;
  locale?: string;
  onClose: () => void;
  onUpdated: (generationId: string, status: MyPublishedTemplateStatus | null) => void;
}) {
  const en = locale.startsWith("en");
  const [title, setTitle] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);

  const isManageMode = Boolean(existing && existing.status !== "rejected");

  useEffect(() => {
    if (!item) return;
    setTitle(existing?.title || suggestTemplateTitle(item.prompt));
    setConsent(false);
    setBusy(false);
  }, [item, existing]);

  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [item, busy, onClose]);

  if (!item) return null;

  const handlePublish = async () => {
    const cleanTitle = title.trim();
    if (!cleanTitle || !consent || busy) return;
    setBusy(true);
    try {
      const res = await publishCommunityTemplate({
        data: { generationId: item.id, title: cleanTitle, consent },
      });
      if (!res.ok) {
        toast.error(
          res.error === "already_exists"
            ? en
              ? "This video is already submitted"
              : "Это видео уже отправлено в шаблоны"
            : en
              ? "Could not publish template"
              : "Не получилось разместить шаблон",
        );
        return;
      }
      onUpdated(item.id, res.template);
      toast.success(
        res.template.status === "approved"
          ? en
            ? "Published to community templates"
            : "Видео размещено в шаблонах сообщества"
          : en
            ? "Sent for moderation"
            : "Отправлено на модерацию - скоро появится в шаблонах",
      );
      onClose();
    } catch {
      toast.error(en ? "Could not publish template" : "Не получилось разместить шаблон");
    } finally {
      setBusy(false);
    }
  };

  const handleUnpublish = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await unpublishCommunityTemplate({ data: { generationId: item.id } });
      if (!res.ok) {
        toast.error(en ? "Could not unpublish template" : "Не получилось снять с публикации");
        return;
      }
      onUpdated(item.id, null);
      toast.success(en ? "Removed from templates" : "Шаблон снят с публикации");
      onClose();
    } catch {
      toast.error(en ? "Could not unpublish template" : "Не получилось снять с публикации");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isManageMode ? (en ? "Template status" : "Статус шаблона") : en ? "Publish to templates" : "Разместить в шаблонах"}
      data-testid="community-template-publish-modal"
      className="fixed inset-0 z-[135] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="w-full max-w-[420px] min-w-0 rounded-2xl border border-border bg-card p-5 text-foreground shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-[16px] font-semibold leading-snug text-foreground">
              {isManageMode
                ? existing?.status === "approved"
                  ? en
                    ? "Published in templates"
                    : "Видео в шаблонах"
                  : en
                    ? "Pending moderation"
                    : "Видео на модерации"
                : en
                  ? "Publish to templates"
                  : "Разместить в шаблонах"}
            </h3>
            <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
              {isManageMode
                ? existing?.status === "approved"
                  ? en
                    ? "Users can find this video in Content Factory and make remixes."
                    : "Другие пользователи видят этот ролик в «Контент-заводе» и могут делать ремиксы."
                  : en
                    ? "Your template is waiting for a quick check before appearing in Content Factory."
                    : "Шаблон ждёт быстрой проверки, после чего появится в «Контент-заводе»."
                : en
                  ? "Your video and prompt will appear in the shared library so other users can remix it."
                  : "Ролик и промпт попадут в общую библиотеку в «Контент-заводе», чтобы другие могли сделать ремикс."}
            </p>
          </div>
          <button
            type="button"
            aria-label={en ? "Close" : "Закрыть"}
            disabled={busy}
            onClick={onClose}
            className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border bg-[var(--pill)] text-foreground transition-colors hover:bg-muted disabled:opacity-50"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        {isManageMode && existing ? (
          <div className="mt-4 space-y-3">
            <div className="rounded-xl border border-border bg-background/60 p-3">
              <p className="truncate text-[13.5px] font-semibold text-foreground">{existing.title}</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[12px] text-muted-foreground">
                <span className="inline-flex rounded-full bg-[var(--pill)] px-2.5 py-0.5 font-medium text-foreground">
                  {existing.status === "approved"
                    ? en
                      ? "In templates"
                      : "В шаблонах"
                    : en
                      ? "Moderation"
                      : "На модерации"}
                </span>
                {existing.remixCount > 0 ? (
                  <span>{formatRemixCount(existing.remixCount, en ? "en" : "ru")}</span>
                ) : null}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={onClose}
                className="inline-flex h-9 cursor-pointer items-center justify-center rounded-xl border border-border bg-transparent px-4 text-[13px] font-semibold text-foreground transition-colors hover:bg-muted disabled:opacity-50"
              >
                {en ? "Close" : "Закрыть"}
              </button>
              <button
                type="button"
                disabled={busy}
                data-testid="community-template-unpublish-submit"
                onClick={() => void handleUnpublish()}
                className="inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-foreground px-4 text-[13px] font-semibold text-background transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {busy ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : null}
                <span>{en ? "Unpublish" : "Снять с публикации"}</span>
              </button>
            </div>
          </div>
        ) : (
          <form
            className="mt-4 space-y-3.5"
            onSubmit={(e) => {
              e.preventDefault();
              void handlePublish();
            }}
          >
            <div>
              <label
                htmlFor="community-template-title"
                className="block text-[12.5px] font-medium text-foreground"
              >
                {en ? "Template title" : "Название шаблона"}
              </label>
              <input
                id="community-template-title"
                type="text"
                value={title}
                maxLength={MAX_TEMPLATE_TITLE_CHARS}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={en ? "Short catchy title" : "Короткое название шаблона"}
                data-testid="community-template-title-input"
                className="mt-1.5 h-10 w-full min-w-0 rounded-xl border border-border bg-background px-3 text-[14px] text-foreground outline-none transition-colors focus:border-foreground/50"
              />
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-background/50 p-3 text-[12.5px] leading-snug text-muted-foreground">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                data-testid="community-template-consent-checkbox"
                className="mt-0.5 size-4 shrink-0 cursor-pointer accent-foreground"
              />
              <span>
                {en
                  ? "I agree to publish this video and prompt to the shared xReels template library so other users can create remixes."
                  : "Соглашаюсь разместить это видео и промпт в общей библиотеке шаблонов xReels для ремиксов другими пользователями."}
              </span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={onClose}
                className="inline-flex h-9 cursor-pointer items-center justify-center rounded-xl border border-border bg-transparent px-4 text-[13px] font-semibold text-foreground transition-colors hover:bg-muted disabled:opacity-50"
              >
                {en ? "Cancel" : "Отмена"}
              </button>
              <button
                type="submit"
                disabled={busy || !title.trim() || !consent}
                data-testid="community-template-publish-submit"
                className="inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-foreground px-4 text-[13px] font-semibold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {busy ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <Sparkles className="size-3.5" aria-hidden="true" />}
                <span>{en ? "Publish" : "Разместить"}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
