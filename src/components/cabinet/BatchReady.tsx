import { useRef, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Download, LoaderCircle, TriangleAlert, Upload } from "lucide-react";
import { Button, cabinetCtaClass } from "@/components/ui/button";
import { ProfileGate } from "./ProfileGate";
import type { ProfileTarget } from "@/lib/profile-sections";
import { ReelPosterPreview } from "./ReelPosterPreview";
import { type Period } from "@/lib/cabinet-content";
import { useT } from "@/lib/cabinet-i18n";
import { publishOutputs, type CabinetOutput } from "@/lib/cabinet.functions";
import { defaultPublishTargets } from "@/lib/publish-targets";
import { type Plan } from "@/lib/plan";
import { SOURCE_ACCEPT } from "@/lib/upload-queue";
import { readySummary } from "@/lib/ready-summary";

/**
 * Готовая партия. Ролики сами встают в свободные слоты календаря (assignCalendarSlots,
 * время пользователя из profiles.posting_slots). На экране только кнопка «Загрузить ещё подложки»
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
}) {
  const t = useT();
  const demo = plan !== "active";
  const publish = useServerFn(publishOutputs);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  /** Файлы, выбранные кнопкой «Выбрать файл», и ключ, чтобы новый выбор начинал загрузку заново. */
  const [picked, setPicked] = useState<{ key: number; files: File[] } | null>(null);

  function pickFiles() {
    if (!renderUpload) return onNewBatch();
    picker.current?.click();
  }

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

  /** «Опубликовать все по расписанию»: отправить в Instagram на уже назначенные слоты. */
  async function run(ids: string[]) {
    setBusy("all");
    setMessage("");
    try {
      const platforms = defaultPublishTargets({
        instagram: instagramConnected ? { username: "" } : null,
        tiktok: tiktokConnected ? { username: "" } : null,
      });
      const res = await publish({
        data: {
          batchId,
          outputIds: ids,
          mode: "schedule",
          periodDays: period.days as 7 | 14 | 30,
          ...(platforms.length ? { platforms } : {}),
        },
      });
      if (!res.ok) setMessage(t.serverError(res.error));
      else if (res.failed) setMessage(t.ready.failedSome(res.failed));
      else setMessage(t.ready.scheduled(t.periods[period.id].short));
      onChanged();
    } catch {
      setMessage(t.ready.errSend);
    } finally {
      setBusy(null);
    }
  }

  const pending = outputs.filter((o) => o.publishStatus !== "published" && o.publishStatus !== "scheduled");
  const summary = readySummary(outputs);

  return (
    <>
      {pickerInput}
      {/* Без надзаголовка, заголовка и карточки календаря: только кнопка «Загрузить ещё подложки». */}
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
                  <a href={o.downloadUrl || o.url} download={`reel-${o.sequence}.mp4`} target="_blank" rel="noreferrer">
                    <Download aria-hidden="true" /> {t.ready.download}
                  </a>
                </Button>
              )}
            </div>
          ))}
        </div>
      )}

      {!demo && (
        <div className="mt-5 flex min-w-0 flex-col gap-3 sm:flex-row sm:flex-wrap">
          {autopostActive && (instagramConnected || tiktokConnected) && pending.length > 0 && summary.added > 0 && (
            <Button
              variant="outline"
              size="xl"
              className={`sm:w-auto ${cabinetCtaClass}`}
              disabled={busy !== null}
              onClick={() => run(pending.map((o) => o.id))}
            >
              {busy && <LoaderCircle className="animate-spin" />}
              {t.ready.publishAll}
            </Button>
          )}
          {autopostActive && !instagramConnected && !tiktokConnected && (
            <ProfileGate
              className="w-full basis-full"
              text={t.ready.needInstagram}
              action={t.profile.toInstagram}
              onAction={() => onOpenProfile("instagram")}
            />
          )}
          <Button variant="hero" size="xl" className={`sm:w-auto ${cabinetCtaClass}`} onClick={pickFiles}>
            <Upload aria-hidden="true" />
            {t.ready.uploadMore}
          </Button>
        </div>
      )}
      {!demo && inlineUpload}
      {message && <p className="mt-3 text-sm text-muted-foreground" role="status">{message}</p>}

      {/* Пока в демо остались подложки — предлагаем добавить их. Пейвол — когда лимит исчерпан. */}
      {demo && demoRemaining > 0 && (
        <div className="mt-6">
          <Button variant="hero" size="xl" className={`sm:w-auto ${cabinetCtaClass}`} onClick={pickFiles}>
            <Upload aria-hidden="true" />
            {t.ready.uploadMore}
          </Button>
          {inlineUpload}
        </div>
      )}
      {demo && demoRemaining <= 0 && (
        <ProfileGate
          className="mt-7"
          text={t.profile.planGate}
          action={t.profile.toPlan}
          onAction={() => onOpenProfile("plan")}
        />
      )}
    </>
  );
}

