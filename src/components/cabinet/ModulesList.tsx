import { AudioLines, KeyRound, ScanFace, Send } from "lucide-react";
import { useEffect, useState } from "react";
import { useT } from "@/lib/cabinet-i18n";
import { ZernioAccountsTab, ZernioConnectCard, type ZernioMockState } from "./ZernioConnectMock";
import { parseZernioMock } from "@/lib/zernio-mock";

/**
 * «Модули»: внешние сервисы, которые подключаются ключом клиента.
 * Один список данных и одна вёрстка карточек для отдельного раздела «Модули» (?section=modules)
 * и для блока «Модули» в настройках кабинета. Владелец разрешил называть здесь эти три сервиса.
 * Подключение пока закрыто: статус «Скоро», поле ключа и кнопка неактивны, ничего не сохраняется.
 */
type ModuleId = "zernio" | "elevenlabs" | "heygen";

const MODULE_IDS: readonly ModuleId[] = ["zernio", "elevenlabs", "heygen"];

const MODULE_NAME: Record<ModuleId, string> = {
  zernio: "Zernio",
  elevenlabs: "ElevenLabs",
  heygen: "HeyGen",
};

const MODULE_ICON: Record<ModuleId, typeof Send> = {
  zernio: Send,
  elevenlabs: AudioLines,
  heygen: ScanFace,
};

/** Карточки трёх модулей: раздел «Модули» и настройки кабинета. */
export function ModulesList({
  compact = false,
  zernioMock = null,
}: {
  compact?: boolean;
  /** Показ состояния Zernio для разработки (?mock=zernio-<состояние>). Без параметра - боевая карточка. */
  zernioMock?: ZernioMockState | null;
}) {
  const c = useT().modules;
  return (
    <ul
      className={
        compact ? "grid min-w-0 grid-cols-1 gap-3" : "grid min-w-0 grid-cols-1 gap-3 md:grid-cols-3"
      }
      data-testid="modules-list"
    >
      {MODULE_IDS.map((id) => {
        const Icon = MODULE_ICON[id];
        const item = c.items[id];
        const inputId = `module-key-${compact ? "settings" : "section"}-${id}`;
        if (id === "zernio")
          return <ZernioConnectCard key={`zernio-${zernioMock ?? "live"}`} initial={zernioMock} />;
        return (
          <li
            key={id}
            className="flex min-w-0 flex-col rounded-2xl border border-border bg-card p-4 dark:bg-muted"
            data-testid={`module-card-${id}`}
            data-module={id}
          >
            <div className="flex min-w-0 items-start gap-3">
              <span
                aria-hidden="true"
                className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border bg-background text-foreground"
              >
                <Icon className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[16px] font-semibold leading-tight">
                  {MODULE_NAME[id]}
                </p>
                <p className="mt-0.5 text-[13px] text-muted-foreground">{item.role}</p>
              </div>
              <span
                className="inline-flex min-h-6 shrink-0 items-center rounded-full border border-border bg-muted px-2 text-[11px] font-semibold text-muted-foreground dark:bg-background"
                data-testid={`module-soon-${id}`}
              >
                {c.soon}
              </span>
            </div>
            <p className="mt-3 text-[14px] leading-snug">{item.text}</p>
            <p
              className="mt-1.5 text-[12.5px] leading-snug text-muted-foreground"
              data-testid={`module-paid-${id}`}
            >
              {c.paid}
            </p>
            <div className="mt-auto min-w-0 pt-4">
              <label
                htmlFor={inputId}
                className="mb-1.5 flex items-center gap-1.5 text-[12px] font-medium text-muted-foreground"
              >
                <KeyRound className="size-3.5" aria-hidden="true" />
                {c.keyLabel}
              </label>
              <input
                id={inputId}
                type="text"
                disabled
                readOnly
                placeholder={c.keyPlaceholder}
                autoComplete="off"
                className="h-10 w-full min-w-0 cursor-not-allowed rounded-xl border border-input bg-background px-3 text-[16px] text-muted-foreground placeholder:text-muted-foreground/70 disabled:opacity-60 md:text-[14px]"
                data-testid={`module-key-${id}`}
              />
              <button
                type="button"
                disabled
                aria-disabled="true"
                title={c.connectHint}
                className="mt-2 inline-flex h-10 w-full cursor-not-allowed items-center justify-center rounded-xl bg-primary px-4 text-[14px] font-semibold text-primary-foreground disabled:opacity-50"
                data-testid={`module-connect-${id}`}
              >
                {c.connect}
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Отдельный раздел кабинета «Модули» (?section=modules). */
export function ModulesSection() {
  const c = useT().modules;
  // Макет Zernio: читаем ?mock= после загрузки в браузере, чтобы не было расхождения с сервером.
  const [zernioMock, setZernioMock] = useState<ZernioMockState | null>(null);
  useEffect(() => {
    setZernioMock(parseZernioMock(window.location.search));
  }, []);
  return (
    <section
      aria-labelledby="modules-title"
      className="mx-auto w-full min-w-0 max-w-[1000px] overflow-x-hidden"
      data-testid="modules-section"
    >
      <header className="min-w-0">
        <h2
          id="modules-title"
          className="text-[20px] font-bold leading-tight tracking-tight sm:text-[22px]"
        >
          {c.title}
        </h2>
        <p className="mt-1.5 max-w-[620px] text-[14px] leading-snug text-muted-foreground">
          {c.lead}
        </p>
      </header>
      <div className="mt-4">
        <ModulesList zernioMock={zernioMock} />
      </div>
    </section>
  );
}

/** Блок «Модули» в настройках кабинета: те же три модуля, что в разделе. */
export function SettingsModulesBlock() {
  const c = useT().modules;
  const [zernioMock, setZernioMock] = useState<ZernioMockState | null>(null);
  useEffect(() => {
    setZernioMock(parseZernioMock(window.location.search));
  }, []);
  return (
    <section
      id="settings-modules"
      className="mt-8 scroll-mt-4"
      aria-labelledby="settings-modules-title"
      data-testid="settings-modules"
    >
      <h2 id="settings-modules-title" className="text-[17px]">
        {c.title}
      </h2>
      <p className="mt-1.5 text-[13px] leading-snug text-muted-foreground">{c.lead}</p>
      <div className="mt-4">
        <ModulesList compact zernioMock={zernioMock} />
      </div>
    </section>
  );
}

/** Вкладка Zernio в кабинете (?section=zernio): открывается кликом по карточке модуля, «Модули» - назад. */
export function ZernioSection({ onBack }: { onBack?: () => void }) {
  const [zernioMock, setZernioMock] = useState<ZernioMockState | null>(null);
  useEffect(() => {
    setZernioMock(parseZernioMock(window.location.search));
  }, []);
  return <ZernioAccountsTab key={`zernio-tab-${zernioMock ?? "live"}`} initial={zernioMock} {...(onBack ? { onBack } : {})} />;
}
