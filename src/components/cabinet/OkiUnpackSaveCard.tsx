import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Check, LoaderCircle, Pencil } from "lucide-react";
import { cn } from "@/lib/utils";
import { saveExpressUnpackToKnowledgeBase } from "@/lib/author-unpack.functions";
import {
  EXPRESS_UNPACK_FIELDS,
  hasAnyExpressUnpackValue,
  parseExpressUnpackReply,
  type ExpressUnpackKbFields,
} from "@/lib/oki-unpack-kb";

const RU = {
  title: "База знаний о тебе",
  subtitle: "Можешь подправить пункты и сразу добавить их в свою базу знаний.",
  editAndSave: "Редактировать и сохранить",
  saveNow: "Сохранить в базу знаний",
  saving: "Сохраняю…",
  collapse: "Свернуть",
  savedTitle: "Сохранено в базу знаний",
  savedNote: "OKI уже учитывает эти данные в ответах, хуках и в разделе «Моя память».",
  editAgain: "Редактировать ещё раз",
  openKb: "Открыть «Базу знаний»",
  extraLabel: "Дополнительно",
  extraPlaceholder: "Любые важные детали о себе, продукте или аудитории...",
  emptyError: "Заполни хотя бы одно поле, чтобы сохранить.",
  saveError: "Не получилось сохранить. Попробуй ещё раз.",
};

const EN: typeof RU = {
  title: "Knowledge base about you",
  subtitle: "You can edit these points and add them straight to your knowledge base.",
  editAndSave: "Edit and save",
  saveNow: "Save to knowledge base",
  saving: "Saving…",
  collapse: "Collapse",
  savedTitle: "Saved to knowledge base",
  savedNote: "OKI already uses this in replies, hooks, and your My Memory section.",
  editAgain: "Edit again",
  openKb: "Open Knowledge base",
  extraLabel: "Additional notes",
  extraPlaceholder: "Any extra details about you, your offer, or audience...",
  emptyError: "Fill in at least one field to save.",
  saveError: "Couldn't save. Try again.",
};

const primaryBtn =
  "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-foreground px-4 text-[15px] font-medium text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const secondaryBtn =
  "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-border bg-transparent px-4 text-[15px] font-medium text-foreground transition-colors hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * Монохромная карточка в конце ответа «Экспресс-распаковки» в чате OKI:
 * позволяет сразу сохранить или отредактировать пункты и записать их в «Базу знаний о тебе».
 */
export function OkiUnpackSaveCard({
  replyText,
  lang = "ru",
  accountId = null,
  onOpenKnowledgeBase,
}: {
  replyText: string;
  lang?: "ru" | "en";
  accountId?: string | null | undefined;
  onOpenKnowledgeBase?: (() => void) | undefined;
}) {
  const t = lang === "en" ? EN : RU;
  const saveFn = useServerFn(saveExpressUnpackToKnowledgeBase);
  const parsed = useMemo(() => parseExpressUnpackReply(replyText), [replyText]);

  const [fields, setFields] = useState<ExpressUnpackKbFields>(parsed.fields);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setFields(parsed.fields);
  }, [parsed]);

  const canSave = hasAnyExpressUnpackValue(fields);
  const showExtra = parsed.fields.extra.trim().length > 0 || fields.extra.trim().length > 0;

  async function handleSave() {
    if (busy) return;
    if (!canSave) {
      setError(t.emptyError);
      setEditing(true);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await saveFn({
        data: {
          ...fields,
          ...(accountId ? { accountId } : {}),
          lang,
        },
      });
      if (!res.ok) {
        setError(res.error || t.saveError);
        return;
      }
      setSaved(true);
      setEditing(false);
    } catch {
      setError(t.saveError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="ml-5 mt-1 min-w-0 max-w-full overflow-hidden rounded-2xl border border-border bg-card p-3.5 text-left sm:p-4"
      data-testid="oki-unpack-save-card"
      aria-label={t.title}
    >
      {saved && !editing ? (
        <div className="min-w-0 space-y-3" data-testid="oki-unpack-saved-state">
          <div className="flex min-w-0 items-start gap-2.5">
            <span className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-foreground text-background">
              <Check className="size-3.5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-[15px] font-semibold leading-snug text-foreground">{t.savedTitle}</p>
              <p className="mt-0.5 text-[14px] leading-snug text-muted-foreground">{t.savedNote}</p>
            </div>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setEditing(true);
                setError("");
              }}
              data-testid="oki-unpack-edit-again"
              className={cn(secondaryBtn, "w-full sm:w-auto")}
            >
              <Pencil className="size-4" aria-hidden="true" />
              {t.editAgain}
            </button>
            {onOpenKnowledgeBase && (
              <button
                type="button"
                onClick={onOpenKnowledgeBase}
                data-testid="oki-unpack-open-kb"
                className={cn(secondaryBtn, "w-full sm:w-auto")}
              >
                {t.openKb}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="min-w-0">
          <p className="text-[15px] font-semibold leading-snug text-foreground">{t.title}</p>
          <p className="mt-1 text-[14px] leading-snug text-muted-foreground">{t.subtitle}</p>

          {editing && (
            <div className="mt-3 space-y-3" data-testid="oki-unpack-editor">
              {EXPRESS_UNPACK_FIELDS.map((meta) => (
                <label key={meta.key} className="block min-w-0">
                  <span className="block text-[14px] font-medium text-foreground">
                    {lang === "en" ? meta.labelEn : meta.labelRu}
                  </span>
                  <textarea
                    rows={2}
                    maxLength={1500}
                    value={fields[meta.key]}
                    placeholder={lang === "en" ? meta.placeholderEn : meta.placeholderRu}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFields((prev) => ({ ...prev, [meta.key]: val }));
                      setError("");
                    }}
                    data-testid={`oki-unpack-field-${meta.key}`}
                    className="mt-1.5 block w-full min-w-0 resize-y rounded-xl border border-border bg-background px-3 py-2.5 text-[16px] leading-snug text-foreground placeholder:text-muted-foreground outline-none [overflow-wrap:anywhere] focus-visible:ring-2 focus-visible:ring-ring"
                  />
                </label>
              ))}
              {showExtra && (
                <label className="block min-w-0">
                  <span className="block text-[14px] font-medium text-foreground">{t.extraLabel}</span>
                  <textarea
                    rows={3}
                    maxLength={2000}
                    value={fields.extra}
                    placeholder={t.extraPlaceholder}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFields((prev) => ({ ...prev, extra: val }));
                      setError("");
                    }}
                    data-testid="oki-unpack-field-extra"
                    className="mt-1.5 block w-full min-w-0 resize-y rounded-xl border border-border bg-background px-3 py-2.5 text-[16px] leading-snug text-foreground placeholder:text-muted-foreground outline-none [overflow-wrap:anywhere] focus-visible:ring-2 focus-visible:ring-ring"
                  />
                </label>
              )}
            </div>
          )}

          {error && (
            <p
              role="alert"
              data-testid="oki-unpack-error"
              className="mt-3 rounded-xl border border-border bg-secondary px-3 py-2 text-[14px] text-foreground"
            >
              {error}
            </p>
          )}

          <div className="mt-3 flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            {!editing ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setEditing(true);
                    setError("");
                  }}
                  disabled={busy}
                  data-testid="oki-unpack-edit-btn"
                  className={cn(primaryBtn, "w-full sm:w-auto")}
                >
                  <Pencil className="size-4" aria-hidden="true" />
                  {t.editAndSave}
                </button>
                <button
                  type="button"
                  onClick={() => void handleSave()}
                  disabled={busy || !canSave}
                  data-testid="oki-unpack-quick-save-btn"
                  className={cn(secondaryBtn, "w-full sm:w-auto")}
                >
                  {busy ? (
                    <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Check className="size-4" aria-hidden="true" />
                  )}
                  {busy ? t.saving : t.saveNow}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => void handleSave()}
                  disabled={busy || !canSave}
                  data-testid="oki-unpack-save-btn"
                  className={cn(primaryBtn, "w-full sm:w-auto")}
                >
                  {busy ? (
                    <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Check className="size-4" aria-hidden="true" />
                  )}
                  {busy ? t.saving : t.saveNow}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditing(false);
                    setError("");
                  }}
                  disabled={busy}
                  data-testid="oki-unpack-collapse-btn"
                  className={cn(secondaryBtn, "w-full sm:w-auto")}
                >
                  {t.collapse}
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
