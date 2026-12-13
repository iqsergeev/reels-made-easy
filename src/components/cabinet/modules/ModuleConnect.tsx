import { ArrowLeft, ExternalLink, KeyRound, Loader2 } from "lucide-react";
import { useState } from "react";
import { MODULE_KEYS_URL, type ModuleKeyId, type ModuleKeyStatus } from "@/lib/module-keys";
import { removeModuleKeyFn, saveModuleKeyFn } from "@/lib/modules.functions";

/** Названия модулей: внутри «Модулей» владелец разрешил называть сервисы. */
export const MODULE_TITLE: Record<ModuleKeyId, string> = { heygen: "HeyGen", elevenlabs: "ElevenLabs" };

const STEPS: Record<ModuleKeyId, string[]> = {
  heygen: [
    "Войди в свой аккаунт HeyGen.",
    "Открой Settings → API и создай ключ.",
    "Скопируй ключ и вставь сюда. Генерации оплачиваются с твоего аккаунта HeyGen.",
  ],
  elevenlabs: [
    "Войди в свой аккаунт ElevenLabs.",
    "Открой Developers → API Keys и создай ключ с доступом к голосам и озвучке.",
    "Скопируй ключ и вставь сюда. Озвучка оплачивается с твоего аккаунта ElevenLabs.",
  ],
};

export function BackButton({ onClick, label = "Модули" }: { onClick: () => void; label?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-9 items-center gap-1.5 rounded-xl px-2 text-[14px] font-medium text-muted-foreground hover:text-foreground"
      data-testid="module-back"
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      {label}
    </button>
  );
}

/** Экран подключения модуля своим ключом: ключ проверяет сервис, хранится на сервере, в браузере - только маска. */
export function ModuleConnect({
  module,
  status,
  onChange,
}: {
  module: ModuleKeyId;
  status: ModuleKeyStatus;
  onChange: (s: ModuleKeyStatus) => void;
}) {
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputId = "module-connect-key-" + module;

  const save = async () => {
    if (!key.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await saveModuleKeyFn({ data: { module, key } });
      if (res.ok) {
        setKey("");
        onChange({ connected: true, mask: res.mask });
      } else setError(res.error);
    } catch {
      setError("Не получилось сохранить ключ. Попробуй ещё раз.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await removeModuleKeyFn({ data: { module } });
      if (res.ok) onChange({ connected: false, mask: null });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-w-0 rounded-2xl border border-border bg-card p-4 dark:bg-muted" data-testid={"module-connect-" + module + "-screen"}>
      {status.connected ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="inline-flex min-h-7 items-center rounded-full bg-primary/15 px-2.5 text-[12px] font-semibold text-foreground" data-testid="module-connected">
            Подключено
          </span>
          {status.mask && <span className="font-mono text-[13px] text-muted-foreground">{status.mask}</span>}
          <button
            type="button"
            onClick={remove}
            disabled={busy}
            className="ml-auto inline-flex h-9 items-center rounded-xl border border-border px-3 text-[13px] font-medium disabled:opacity-50"
            data-testid="module-disconnect"
          >
            Отключить
          </button>
        </div>
      ) : (
        <>
          <p className="text-[15px] font-semibold">Подключи свой аккаунт {MODULE_TITLE[module]}</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-[14px] leading-snug text-muted-foreground">
            {STEPS[module].map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <a
            href={MODULE_KEYS_URL[module]}
            target="_blank"
            rel="noreferrer"
            className="mt-2 inline-flex items-center gap-1 text-[13px] font-medium text-brand underline-offset-2 hover:underline"
          >
            Где взять ключ <ExternalLink className="size-3.5" aria-hidden="true" />
          </a>
          <label htmlFor={inputId} className="mb-1.5 mt-3 flex items-center gap-1.5 text-[12px] font-medium text-muted-foreground">
            <KeyRound className="size-3.5" aria-hidden="true" />
            Ключ {MODULE_TITLE[module]}
          </label>
          <input
            id={inputId}
            type="password"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void save();
            }}
            placeholder="Вставь сюда свой ключ"
            autoComplete="off"
            spellCheck={false}
            className="h-11 w-full min-w-0 rounded-xl border border-input bg-background px-3 text-[16px] md:text-[14px]"
            data-testid="module-connect-input"
          />
          {error && (
            <p className="mt-2 text-[13px] text-destructive" role="alert" data-testid="module-connect-error">
              {error}
            </p>
          )}
          <button
            type="button"
            onClick={save}
            disabled={busy || !key.trim()}
            className="mt-3 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-[15px] font-semibold text-primary-foreground disabled:opacity-50"
            data-testid="module-connect-save"
          >
            {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            Подключить
          </button>
          <p className="mt-2 text-[12px] leading-snug text-muted-foreground">Ключ хранится зашифрованным на сервере и в браузер не возвращается.</p>
        </>
      )}
    </div>
  );
}
