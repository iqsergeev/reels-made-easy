import { forwardRef, useImperativeHandle, useRef, useState } from "react";
import { LoaderCircle, RotateCcw, X } from "lucide-react";
import { Button, cabinetCtaClass } from "@/components/ui/button";
import {
  MAX_SHOTS,
  checkShots,
  scanProfileScreenshots,
  type ProfileScan,
} from "@/lib/profile-scan";
import { useLang } from "@/lib/i18n";
import { useT } from "@/lib/cabinet-i18n";

/** Управление выбором файлов с кнопки «Загрузить скриншот» на шаге 1. */
export type ProfileScanHandle = { open: () => void };

/**
 * Разбор скриншота профиля: скрытый input и статус после выбора файла.
 * Удачный разбор сразу ведёт дальше (onDone).
 */
export const ProfileScanCard = forwardRef<
  ProfileScanHandle,
  {
    onDone: (scan: ProfileScan) => void;
    disabled?: boolean;
    onBusy?: (busy: boolean) => void;
  }
>(function ProfileScanCard({ onDone, disabled = false, onBusy }, ref) {
  const input = useRef<HTMLInputElement>(null);
  const { lang } = useLang();
  const t = useT();
  const [shots, setShots] = useState<{ file: File; url: string }[]>([]);
  const [busy, setBusy] = useState(false);
  /** error — наша проверка файлов, notice — ответ сервиса: он не ошибка пользователя. */
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useImperativeHandle(ref, () => ({
    open: () => {
      if (!busy && !disabled) input.current?.click();
    },
  }));

  async function run(files: File[]) {
    setError("");
    setNotice("");
    setBusy(true);
    onBusy?.(true);
    const result = await scanProfileScreenshots(files, lang);
    setBusy(false);
    onBusy?.(false);
    if (!result.ok) {
      setNotice(result.message);
      return;
    }
    onDone(result.scan);
  }

  function pick(list: FileList | null) {
    if (!list?.length) return;
    const files = Array.from(list).slice(0, MAX_SHOTS);
    const problem = checkShots(files, lang);
    if (problem) {
      setError(problem);
      return;
    }
    shots.forEach((s) => URL.revokeObjectURL(s.url));
    setShots(files.map((file) => ({ file, url: URL.createObjectURL(file) })));
    void run(files);
  }

  function remove(index: number) {
    setShots((prev) => {
      const item = prev[index];
      if (item) URL.revokeObjectURL(item.url);
      return prev.filter((_, i) => i !== index);
    });
    setNotice("");
  }

  const visible = shots.length > 0 || error || notice;

  return (
    <section aria-label={t.scan.aria} className={visible ? "mt-4" : undefined}>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        className="sr-only"
        data-testid="shot-input"
        onChange={(e) => {
          pick(e.target.files);
          e.target.value = "";
        }}
      />

      {shots.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {shots.map((s, i) => (
            <div key={s.url} className="relative">
              <img
                src={s.url}
                alt={t.scan.shotAlt(i + 1)}
                className="h-24 w-16 rounded-md border border-border object-cover"
              />
              {!busy && (
                <button
                  type="button"
                  aria-label={t.scan.removeShot(i + 1)}
                  onClick={() => remove(i)}
                  className="absolute -right-2 -top-2 flex size-6 cursor-pointer items-center justify-center rounded-full border border-border bg-card text-muted-foreground hover:text-foreground"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {notice && shots.length > 0 && !busy && (
        <Button
          variant="outline"
          size="xl"
          className={`mt-3 ${cabinetCtaClass}`}
          onClick={() => void run(shots.map((s) => s.file))}
        >
          <RotateCcw aria-hidden="true" />
          {t.scan.retry}
        </Button>
      )}

      {busy && (
        <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          {t.scan.reading}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="mt-3 text-sm text-muted-foreground">
          {notice}
        </p>
      )}
    </section>
  );
});

ProfileScanCard.displayName = "ProfileScanCard";
