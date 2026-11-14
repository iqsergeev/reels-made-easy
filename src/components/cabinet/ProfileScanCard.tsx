import { useRef, useState } from "react";
import { ImageUp, LoaderCircle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  MAX_SHOTS,
  checkShots,
  scanProfileScreenshots,
  type ProfileScan,
} from "@/lib/profile-scan";
import type { Brief } from "@/lib/cabinet-content";

/** Разбор скриншотов профиля: быстрее, чем заполнять поля руками,
 *  и не требует подключать Instagram ради одной ниши. */
export function ProfileScanCard({
  onFilled,
  onNotes,
}: {
  onFilled: (patch: Partial<Brief>) => void;
  /** Наблюдения по профилю: уходят в генерацию хуков. */
  onNotes?: ((notes: string[]) => void) | undefined;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [shots, setShots] = useState<{ file: File; url: string }[]>([]);
  const [busy, setBusy] = useState(false);
  /** error — наша проверка файлов, notice — ответ сервиса: он не ошибка пользователя. */
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [scan, setScan] = useState<ProfileScan | null>(null);

  function add(files: FileList | null) {
    if (!files) return;
    const picked = Array.from(files).slice(0, MAX_SHOTS - shots.length);
    const problem = checkShots(picked);
    if (problem) {
      setError(problem);
      return;
    }
    setError("");
    setScan(null);
    setShots((prev) => [
      ...prev,
      ...picked.map((file) => ({ file, url: URL.createObjectURL(file) })),
    ]);
  }

  function remove(index: number) {
    setShots((prev) => {
      const item = prev[index];
      if (item) URL.revokeObjectURL(item.url);
      return prev.filter((_, i) => i !== index);
    });
    setScan(null);
  }

  async function run() {
    const problem = checkShots(shots.map((s) => s.file));
    if (problem) {
      setError(problem);
      return;
    }
    setError("");
    setNotice("");
    setBusy(true);
    const result = await scanProfileScreenshots(shots.map((s) => s.file));
    setBusy(false);
    if (!result.ok) {
      setNotice(result.message);
      return;
    }
    setScan(result.scan);
    onFilled({
      niche: result.scan.niche,
      product: result.scan.product,
      audience: result.scan.audience,
    });
    onNotes?.(result.scan.notes);
  }

  return (
    <section
      aria-label="Разбор профиля"
      className="mt-6 max-w-[760px] rounded-lg border border-border bg-stage p-5 shadow-card"
    >
      <div className="font-semibold">Заполнить за тебя по скриншотам</div>
      <p className="mt-1 text-sm text-muted-foreground">
        Скинь скриншот профиля, сетки постов или статистики — до {MAX_SHOTS} штук. Прочитаем
        описание, темы постов и охваты и заполним всё сами. Подключать Instagram для этого не нужно.
      </p>

      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        className="sr-only"
        onChange={(e) => {
          add(e.target.files);
          e.target.value = "";
        }}
      />

      {shots.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {shots.map((s, i) => (
            <div key={s.url} className="relative">
              <img
                src={s.url}
                alt={`Скриншот ${i + 1}`}
                className="h-24 w-16 rounded-md border border-border object-cover"
              />
              <button
                type="button"
                aria-label={`Убрать скриншот ${i + 1}`}
                onClick={() => remove(i)}
                className="absolute -right-2 -top-2 flex size-6 cursor-pointer items-center justify-center rounded-full border border-border bg-card text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button
          variant="outline"
          size="lg"
          onClick={() => input.current?.click()}
          disabled={shots.length >= MAX_SHOTS}
        >
          <ImageUp aria-hidden="true" />
          {shots.length ? "Добавить ещё" : "Выбрать скриншоты"}
        </Button>
        {shots.length > 0 && (
          <Button variant="hero" size="lg" onClick={() => void run()} disabled={busy}>
            {busy && <LoaderCircle className="animate-spin" aria-hidden="true" />}
            {busy ? "Читаем…" : "Разобрать"}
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

      {scan && (
        <div className="mt-4 rounded-lg border border-peach/60 bg-accent p-4">
          <div className="text-xs font-extrabold uppercase tracking-wide text-brand">
            Что увидели
          </div>
          <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-sm">
            {scan.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-muted-foreground">
            Поля ниже заполнены по этим наблюдениям — поправь, если что-то не так.
          </p>
        </div>
      )}
    </section>
  );
}
