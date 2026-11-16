import { useRef, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, Download, LoaderCircle, Lock, Send, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Eyebrow } from "./ChoiceChip";
import { ProfileGate } from "./ProfileGate";
import type { ProfileSection } from "@/lib/profile-sections";
import { ReadyReelPreview } from "./ReadyReelPreview";
import { calendarReelChipClass } from "@/lib/calendar-reel-kind";
import { type Period } from "@/lib/cabinet-content";
import { formatSlotStamp } from "@/lib/calendar-slots";
import { useT } from "@/lib/cabinet-i18n";
import { publishOutputs, type CabinetOutput } from "@/lib/cabinet.functions";
import { type Plan } from "@/lib/plan";
import { SOURCE_ACCEPT } from "@/lib/upload-queue";

/** Готовая партия: настоящие ролики текущей партии. В демо сервер отдаёт только три. */
export function BatchReady({
  plan,
  period,
  batchId,
  outputs,
  nicheLabel,
  demoRemaining = 0,
  autopostActive = false,
  instagramConnected = false,
  onChanged,
  onNewBatch,
  onOpenProfile,
  renderUpload,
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
  onChanged: () => void;
  /** Запасной путь без встроенной загрузки: открыть экран загрузки. */
  onNewBatch: () => void;
  /** Instagram и тарифы — во вкладке «Настройки профиля»: открыть нужный раздел. */
  onOpenProfile: (section: ProfileSection) => void;
  /**
   * Встроенная загрузка: кнопка «Выбрать файл» открывает системный выбор файлов,
   * и выбранные файлы грузятся прямо здесь (тот же StartStep, те же проверки и лимиты).
   */
  renderUpload?: (files: File[], onCancel: () => void) => ReactNode;
}) {
  const t = useT();
  const STATUS = t.ready.status;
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

  async function run(ids: string[], key: string, mode: "now" | "schedule") {
    setBusy(key);
    setMessage("");
    try {
      const res = await publish({ data: { batchId, outputIds: ids, mode, periodDays: period.days as 7 | 14 | 30 } });
      if (!res.ok) setMessage(t.serverError(res.error));
      else if (res.failed) setMessage(t.ready.failedSome(res.failed));
      else setMessage(mode === "now" ? t.ready.sentNow : t.ready.scheduled(t.periods[period.id].short));
      onChanged();
    } catch {
      setMessage(t.ready.errSend);
    } finally {
      setBusy(null);
    }
  }

  const pending = outputs.filter((o) => o.publishStatus !== "published" && o.publishStatus !== "scheduled");

  return (
    <>
      {pickerInput}
      {demo && <Eyebrow>{t.ready.eyebrowDemo}</Eyebrow>}
      <h1 className={`${demo ? "mt-2 " : ""}text-[32px] leading-tight`}>{t.ready.title}</h1>

      {!demo && (
        <div className="mt-5 flex min-w-0 flex-col gap-3 sm:flex-row sm:flex-wrap">
          {autopostActive && instagramConnected && (
            <Button
              variant="hero"
              size="xl"
              className="h-auto min-h-14 w-full min-w-0 max-w-full whitespace-normal px-4 text-center text-[13px] leading-snug sm:w-auto sm:px-8 sm:text-sm"
              disabled={!pending.length || busy !== null}
              onClick={() => run(pending.map((o) => o.id), "all", "schedule")}
            >
              {busy === "all" && <LoaderCircle className="animate-spin" />}
              {t.ready.publishAll}
            </Button>
          )}
          {autopostActive && !instagramConnected && (
            <ProfileGate
              className="w-full basis-full"
              text={t.ready.needInstagram}
              action={t.profile.toInstagram}
              onAction={() => onOpenProfile("instagram")}
            />
          )}
          <Button variant="outline" size="xl" className="w-full min-w-0 max-w-full sm:w-auto" onClick={pickFiles}>
            <Upload aria-hidden="true" />
            {t.ready.pickFile}
          </Button>
        </div>
      )}
      {!demo && inlineUpload}
      {message && <p className="mt-3 text-sm text-muted-foreground" role="status">{message}</p>}

      {outputs.length === 0 && (
        <p className="mt-6 text-sm text-muted-foreground" role="status">
          {t.ready.noOutputs}
        </p>
      )}

      <div className="mt-8 grid max-w-[900px] grid-cols-2 gap-4 sm:grid-cols-3">
        {outputs.map((o) => (
          <div key={o.id} className="flex flex-col gap-2 rounded-lg border border-border bg-card p-2">
            <div className="relative aspect-[9/16] overflow-hidden rounded-md bg-muted">
              {o.url ? (
                <ReadyReelPreview src={o.url} />
              ) : (
                <div className="flex size-full items-center justify-center p-3 text-center text-xs text-muted-foreground">
                  {t.ready.noPreview}
                </div>
              )}
              {/* Хук и знак уже выжжены в готовом ролике — CSS-оверлей только на заглушке без видео. */}
              {!o.url && o.hook && (
                <span className="pointer-events-none absolute inset-x-[8%] top-1/2 -translate-y-1/2 text-center text-xs font-bold leading-snug text-white">
                  <span className="inline-block rounded-md bg-black/45 px-2 py-1 shadow-[0_1px_8px_rgba(0,0,0,0.85)]">
                    {o.hook}
                  </span>
                </span>
              )}
              {!o.url && demo && (
                <span className="pointer-events-none absolute inset-x-[8%] bottom-[11%] text-center text-[10px] font-bold uppercase tracking-wider text-white">
                  <span className="inline-block rounded-sm bg-black/40 px-1.5 py-0.5 shadow-[0_1px_6px_rgba(0,0,0,0.8)]">
                    {t.ready.watermark}
                  </span>
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 px-1 text-xs font-semibold text-brand">
              <span className="flex items-center gap-1">
                <CheckCircle2 className="size-3.5" aria-hidden="true" /> {t.ready.done}
              </span>
              {o.kind === "reach" && (
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${calendarReelChipClass("reach")}`}>
                  {t.calendar.typeReach}
                </span>
              )}
            </div>
            <div className="whitespace-pre-line px-1 text-sm font-medium leading-snug">{o.caption || o.hook}</div>
            {o.scheduledFor && (
              <div className="px-1 text-xs text-muted-foreground">
                {t.ready.calendarSlot(formatSlotStamp(o.scheduledFor, t.locale))}
              </div>
            )}
            {STATUS[o.publishStatus] && (
              <div className="px-1 text-xs text-muted-foreground">{STATUS[o.publishStatus]}</div>
            )}
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" size="sm" className="flex-1">
                <a href={o.downloadUrl || o.url} download={`reel-${o.sequence}.mp4`} target="_blank" rel="noreferrer">
                  <Download /> {t.ready.download}
                </a>
              </Button>
              {autopostActive && instagramConnected && o.publishStatus !== "published" && o.publishStatus !== "scheduled" && (
                <Button
                  size="sm"
                  className="flex-1"
                  disabled={busy !== null}
                  onClick={() => run([o.id], o.id, "now")}
                >
                  {busy === o.id ? <LoaderCircle className="animate-spin" /> : <Send />} {t.ready.publish}
                </Button>
              )}
              {demo && demoRemaining <= 0 && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="h-auto min-h-8 w-full basis-full whitespace-normal py-1.5 text-xs"
                  onClick={() => onOpenProfile("plan")}
                >
                  <Lock aria-hidden="true" /> {t.ready.publishCalendar}
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Пока в демо остались подложки — предлагаем добавить их. Пейвол — когда лимит исчерпан. */}
      {demo && demoRemaining > 0 && (
        <div className="mt-8">
          <Button variant="hero" size="xl" onClick={pickFiles}>
            {t.ready.addMoreDemo(demoRemaining)}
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
