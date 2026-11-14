import { useRef, useState } from "react";
import { Image as ImageIcon, ImageUp, LoaderCircle, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  MAX_SHOTS,
  checkShots,
  scanProfileScreenshots,
  type ProfileScan,
} from "@/lib/profile-scan";
import { useLang } from "@/lib/i18n";
import { useT } from "@/lib/cabinet-i18n";

/**
 * Путь «скриншот профиля» на первом шаге: выбрал картинку — разбор стартует сам,
 * без лишней кнопки. Удачный разбор сразу ведёт дальше (onDone).
 */
export function ProfileScanCard({
  onDone,
  disabled = false,
  onBusy,
}: {
  onDone: (scan: ProfileScan) => void;
  disabled?: boolean;
  onBusy?: (busy: boolean) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const { lang } = useLang();
  const t = useT();
  const [shots, setShots] = useState<{ file: File; url: string }[]>([]);
  const [busy, setBusy] = useState(false);
  /** error — наша проверка файлов, notice — ответ сервиса: он не ошибка пользователя. */
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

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

  return (
    <section
      aria-label={t.scan.aria}
      className="flex flex-col rounded-lg border border-border bg-card p-5 shadow-card"
    >
      <div className="flex items-center gap-2 font-display text-[19px] font-semibold">
        <ImageIcon className="size-5 text-brand" aria-hidden="true" />
        {t.onboard.shotTitle}
      </div>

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
        <div className="mt-4 flex flex-wrap gap-2">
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

      <div className="mt-auto flex flex-col gap-2 pt-4">
        <Button
          variant="hero"
          size="xl"
          className="w-full"
          onClick={() => input.current?.click()}
          disabled={busy || disabled}
        >
          {busy ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <ImageUp aria-hidden="true" />}
          {busy ? t.scan.reading : t.scan.pick}
        </Button>
        {notice && shots.length > 0 && !busy && (
          <Button
            variant="outline"
            size="xl"
            className="w-full"
            onClick={() => void run(shots.map((s) => s.file))}
          >
            <RotateCcw aria-hidden="true" />
            {t.scan.retry}
          </Button>
        )}
      </div>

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
}
