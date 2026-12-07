import { useEffect, useRef, useState, type MutableRefObject, type ReactNode } from "react";
import { Download, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ProfileGate } from "./ProfileGate";
import type { ProfileTarget } from "@/lib/profile-sections";
import { ReelPosterPreview } from "./ReelPosterPreview";
import { SaveVideoLink } from "./SaveVideoLink";
import { readableReelName } from "@/lib/saved-video";
import { type Period } from "@/lib/cabinet-content";
import { useT } from "@/lib/cabinet-i18n";
import { type CabinetOutput } from "@/lib/cabinet.functions";
import { type Plan } from "@/lib/plan";
import { SOURCE_ACCEPT } from "@/lib/upload-queue";
import { readySummary } from "@/lib/ready-summary";
import { OkiFeedbackCard } from "./OkiFeedbackCard";

/**
 * Готовая сборка. Ролики сами встают в свободные слоты календаря (assignCalendarSlots,
 * время пользователя из profiles.posting_slots). «Загрузить ещё» живёт в строке подложек выше
 * (и плашка о пропущенных битых видео, если были): без заголовка и карточки календаря.
 */
export function BatchReady({
  plan,
  period,
  batchId,
  outputs,
  nicheLabel,
  demoRemaining = 0,
  autopostActive = false,
  instagramConnected = false,
  tiktokConnected = false,
  onChanged,
  onNewBatch,
  onOpenProfile,
  onOpenCalendar,
  renderUpload,
  skipped = 0,
  uploadMoreRef,
}: {
  plan: Plan;
  period: Period;
  batchId: string;
  outputs: CabinetOutput[];
  totalOutputs: number;
  nicheLabel: string;
  /** Сколько подложек ещё можно добавить в демо. Пейвол — когда лимит исчерпан. */
  demoRemaining?: number;
  /** Аддон автопубликации: без него кнопки публикации в Zernio скрыты. */
  autopostActive?: boolean;
  instagramConnected?: boolean;
  tiktokConnected?: boolean;
  onChanged: () => void;
  /** Запасной путь без встроенной загрузки: открыть экран загрузки. */
  onNewBatch: () => void;
  /** Instagram и тарифы — во вкладке «Настройки профиля»: открыть нужный раздел. */
  onOpenProfile: (section: ProfileTarget) => void;
  /** «Открыть календарь». */
  onOpenCalendar: () => void;
  /**
   * Встроенная загрузка: кнопка «Выбрать файл» открывает системный выбор файлов,
   * и выбранные файлы грузятся прямо здесь (тот же StartStep, те же проверки и лимиты).
   */
  renderUpload?: (files: File[], onCancel: () => void) => ReactNode;
  /** Сколько видео воркер пропустил в этой сборке (битый файл): плашка над итогом. */
  skipped?: number;
  /** Кнопка «Загрузить ещё» в строке подложек вызывает этот старт новой сборки из галереи. */
  uploadMoreRef?: MutableRefObject<(() => void) | null> | undefined;
}) {
  const t = useT();
  const demo = plan !== "active";
  const picker = useRef<HTMLInputElement>(null);
  /** Файлы, выбранные кнопкой «Выбрать файл», и ключ, чтобы новый выбор начинал загрузку заново. */
  const [picked, setPicked] = useState<{ key: number; files: File[] } | null>(null);

  function pickFiles() {
    if (!renderUpload) return onNewBatch();
    picker.current?.click();
  }

  useEffect(() => {
    if (!uploadMoreRef) return;
    uploadMoreRef.current = pickFiles;
    return () => {
      if (uploadMoreRef.current === pickFiles) uploadMoreRef.current = null;
    };
  });

  const pickerInput = (
    <input
      ref={picker}
      type="file"
      accept={SOURCE_ACCEPT}
      multiple
      className="sr-only"
      tabIndex={-1}
      aria-hidden="true"
      onChange={(event) => {
        const files = Array.from(event.target.files ?? []);
        event.target.value = "";
        if (files.length) setPicked((cur) => ({ key: (cur?.key ?? 0) + 1, files }));
      }}
    />
  );
  const inlineUpload =
    picked && renderUpload ? (
      <div key={picked.key} className="mt-5 max-w-[720px] rounded-lg border border-border bg-card p-4">
        {renderUpload(picked.files, () => setPicked(null))}
      </div>
    ) : null;

  const summary = readySummary(outputs);

  return (
    <>
      {pickerInput}
      {/* Без надзаголовка, заголовка, карточки календаря и большой кнопки загрузки: она в строке подложек. */}
      <h1 className="sr-only">{t.ready.title}</h1>

      {skipped > 0 && (
        <p
          className="mt-6 flex w-full max-w-[520px] items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm leading-snug"
          role="alert"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
          <span>{t.ready.skippedBroken(skipped)}</span>
        </p>
      )}

      {outputs.length === 0 && (
        <p className="mt-6 text-sm text-muted-foreground" role="status">
          {t.ready.noOutputs}
        </p>
      )}
      {/* Ролики без даты (календарь занят на 90 вперёд) - важно не потерять: строка и превью со «Скачать». */}
      {summary.unslotted.length > 0 && (
        <p className="mt-6 max-w-[520px] text-sm leading-snug text-muted-foreground" role="status">
          {t.ready.noSlot(summary.unslotted.length)}
        </p>
      )}

      {/* Без слота (календарь заполнен на 90 роликов вперёд) — ролики не теряем: превью и «Скачать». */}
      {summary.unslotted.length > 0 && (
        <div className="mt-4 grid max-w-[520px] grid-cols-3 gap-2">
          {summary.unslotted.map((o) => (
            <div key={o.id} className="flex flex-col gap-1.5">
              <div className="relative aspect-[9/16] overflow-hidden rounded-md bg-muted">
                {o.url ? (
                  <ReelPosterPreview outputId={o.id} src={o.url} posterUrl={o.posterUrl} />
                ) : (
                  <div className="flex size-full items-center justify-center p-2 text-center text-[11px] text-muted-foreground">
                    {t.ready.noPreview}
                  </div>
                )}
              </div>
              {(o.downloadUrl || o.url) && (
                <Button asChild variant="outline" size="sm" className="h-8 text-[12px]">
                  <SaveVideoLink url={o.downloadUrl || o.url} name={readableReelName(o.hook, `reel-${o.sequence}`)}>
                    <Download aria-hidden="true" /> {t.ready.download}
                  </SaveVideoLink>
                </Button>
              )}
            </div>
          ))}
        </div>
      )}

      {!demo && autopostActive && !instagramConnected && !tiktokConnected && (
        <div className="mt-5">
          <ProfileGate
            text={t.ready.needInstagram}
            action={t.profile.toInstagram}
            onAction={() => onOpenProfile("instagram")}
          />
        </div>
      )}
      {!demo && inlineUpload}

      {/* Пока в демо остались подложки, «Загрузить ещё» в строке выше запускает новую сборку. Пейвол - когда лимит исчерпан. */}
      {demo && demoRemaining > 0 && inlineUpload}
      {demo && demoRemaining <= 0 && (
        <ProfileGate
          className="mt-7"
          text={t.profile.planGate}
          action={t.profile.toPlan}
          onAction={() => onOpenProfile("plan")}
        />
      )}

      {/* OKI после готового ролика изредка спрашивает, что было неудобно (решает сервер, не чаще раза в несколько дней). */}
      {outputs.length > 0 && <OkiFeedbackCard point="reel" className="mt-8 max-w-[520px]" />}
    </>
  );
}

