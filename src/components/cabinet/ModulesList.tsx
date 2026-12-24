import { AudioLines, KeyRound, Lock, ScanFace, Send } from "lucide-react";
import type { ModuleKeyId, ModuleKeysState } from "@/lib/module-keys";
import { getModuleBalances, getModuleKeys } from "@/lib/modules.functions";
import { moduleBalanceText, type ModuleBalances } from "@/lib/module-balance";
import { BackButton, MODULE_TITLE, ModuleConnect } from "./modules/ModuleConnect";
import { lazy, Suspense, useEffect, useState } from "react";
import { useT } from "@/lib/cabinet-i18n";
import { useLang } from "@/lib/i18n";
import { ZernioAccountsTab, ZernioConnectCard, type ZernioMockState } from "./ZernioConnectMock";
import { parseZernioMock } from "@/lib/zernio-mock";

// Download each editor only when a connected account opens it, not to draw the three cards.
const AvatarStudio = lazy(async () => ({ default: (await import("./modules/AvatarStudio")).AvatarStudio }));
const ElevenVoices = lazy(async () => ({ default: (await import("./modules/ElevenVoices")).ElevenVoices }));

function ToolLoading() {
  const { lang } = useLang();
  return <p role="status" className="text-[14px] text-muted-foreground">{lang === "en" ? "Loading…" : "Загружаю…"}</p>;
}


/**
 * «Модули»: внешние сервисы, которые подключаются ключом клиента.
 * Один список данных и одна вёрстка карточек для раздела «Модули» (?section=modules). Владелец разрешил называть здесь эти три сервиса.
 * HeyGen и ElevenLabs (1.443) подключаются своим ключом пользователя: «Добавить ключ» ведёт на экран подключения.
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

/** Карточки трёх модулей: раздел «Модули». */
export function ModulesList({
  compact = false,
  zernioMock = null,
  keys = null,
  onOpen,
  productionLocked = false,
  balances = null,
}: {
  productionLocked?: boolean;
  compact?: boolean;
  /** Статус своих ключей HeyGen и ElevenLabs (маска); null - ещё читаем. */
  keys?: ModuleKeysState | null;
  /** Открыть экран модуля: подключение ключом или работа с модулем. */
  onOpen?: (id: ModuleKeyId) => void;
  /** Показ состояния Zernio для разработки (?mock=zernio-<состояние>). Без параметра - боевая карточка. */
  zernioMock?: ZernioMockState | null;
  /** Остаток баланса ElevenLabs и HeyGen; null - ещё нет данных или не удалось получить. */
  balances?: ModuleBalances | null;
}) {
  const t = useT();
  const { lang } = useLang();
  const c = t.modules;
  return (
    <ul
      className={
        compact ? "grid min-w-0 grid-cols-1 gap-3" : "grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3"
      }
      data-testid="modules-list"
    >
      {MODULE_IDS.map((id) => {
        const Icon = MODULE_ICON[id];
        const item = c.items[id];
        if (id === "zernio")
          return <ZernioConnectCard key={`zernio-${zernioMock ?? "live"}`} initial={zernioMock} />;
        return (
          <li
            key={id}
            className="flex min-w-0 flex-col rounded-2xl border border-border bg-card p-4 dark:bg-muted"
            data-testid={`module-card-${id}`}
            data-module={id}
          >
            <div className="flex min-w-0 items-center justify-between gap-2" data-testid={"module-head-" + id}>
              <span
                aria-hidden="true"
                className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border bg-background text-foreground"
              >
                <Icon className="size-5" />
              </span>
              <span
                className="inline-flex min-h-6 shrink-0 items-center whitespace-nowrap rounded-full border border-border bg-muted px-2 text-[11px] font-semibold text-muted-foreground dark:bg-background"
                data-testid={"module-status-" + id}
              >
                {keys?.[id].connected ? "Подключено" : "Не подключено"}
              </span>
            </div>
            <div className="mt-3 min-w-0">
              <p className="break-words text-[16px] font-semibold leading-tight" data-testid={"module-name-" + id}>
                {MODULE_NAME[id]}
              </p>
              <p className="mt-0.5 text-[13px] text-muted-foreground">{item.role}</p>
            </div>
            <p className="mt-3 text-[14px] leading-snug">{item.text}</p>
            <p
              className="mt-1.5 text-[12.5px] leading-snug text-muted-foreground"
              data-testid={`module-paid-${id}`}
            >
              {c.paid}
            </p>
            <div className="mt-auto min-w-0 pt-4">
              {keys && keys[id].connected && keys[id].mask && (
                <p className="mb-2 flex items-center gap-1.5 text-[12px] text-muted-foreground">
                  <KeyRound className="size-3.5" aria-hidden="true" />
                  {c.keyLabel}: <span className="font-mono">{keys[id].mask}</span>
                </p>
              )}
              {keys?.[id].connected && <ModuleBalanceLine id={id} balances={balances} lang={lang} className="mb-2 text-[13px] leading-snug text-foreground" />}
              <button
                type="button"
                onClick={() => onOpen?.(id)}
                disabled={productionLocked || !onOpen}
                className="inline-flex h-10 w-full items-center justify-center rounded-xl bg-primary px-4 text-[14px] font-semibold text-primary-foreground disabled:opacity-50"
                data-testid={"module-connect-" + id}
              >
                {productionLocked && <Lock className="mr-1.5 size-3" aria-hidden="true" />}
                {productionLocked ? t.subscriptionPage.launch.later : keys?.[id].connected ? (id === "heygen" ? "Создать видео" : "Открыть") : "Добавить ключ"}
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Остаток баланса подключённых ElevenLabs и HeyGen: грузим лениво при открытии списка или экрана модуля. Ошибка - строку не показываем. */
function useModuleBalances(enabled: boolean): ModuleBalances | null {
  const [balances, setBalances] = useState<ModuleBalances | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    Promise.resolve()
      .then(() => getModuleBalances())
      .then((b) => {
        if (alive) setBalances(b);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [enabled]);
  return balances;
}

function ModuleBalanceLine({ id, balances, lang, className }: { id: ModuleKeyId; balances: ModuleBalances | null; lang: string; className?: string }) {
  const b = balances?.[id];
  if (!b) return null;
  return (
    <p className={className ?? "mt-2 text-[13px] leading-snug text-foreground"} data-testid={"module-balance-" + id}>
      {moduleBalanceText(b, lang === "en" ? "en" : "ru")}
    </p>
  );
}

type ModuleView = "list" | ModuleKeyId;

function viewFromUrl(): ModuleView {
  const m = new URLSearchParams(window.location.search).get("module");
  return m === "heygen" || m === "elevenlabs" ? m : "list";
}

/** Отдельный раздел кабинета «Модули» (?section=modules): пункт «Модули» в боковой панели и в меню профиля.
 * ?module=heygen | elevenlabs - экран модуля (подключение ключом, затем «Видео с аватаром» или голоса). */
export function ModulesSection({ legacyAccess = true }: { legacyAccess?: boolean }) {
  const c = useT().modules;
  // Макет Zernio: читаем ?mock= после загрузки в браузере, чтобы не было расхождения с сервером.
  const [zernioMock, setZernioMock] = useState<ZernioMockState | null>(null);
  const [view, setView] = useState<ModuleView>("list");
  const [keys, setKeys] = useState<ModuleKeysState | null>(null);
  const [canGenerate, setCanGenerate] = useState(false);
  const { lang } = useLang();
  const anyConnected = Boolean(keys?.heygen.connected || keys?.elevenlabs.connected);
  const balances = useModuleBalances(legacyAccess && anyConnected);
  useEffect(() => {
    setZernioMock(parseZernioMock(window.location.search));
    setView(viewFromUrl());
    const onPop = () => setView(viewFromUrl());
    window.addEventListener("popstate", onPop);
    Promise.resolve()
      .then(() => getModuleKeys())
      .then((r) => {
        setKeys(r.keys);
        setCanGenerate(r.canGenerate);
      })
      .catch(() => setKeys({ heygen: { connected: false, mask: null }, elevenlabs: { connected: false, mask: null } }));
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const open = (next: ModuleView) => {
    setView(next);
    const q = new URLSearchParams(window.location.search);
    if (next === "list") q.delete("module");
    else q.set("module", next);
    const s = q.toString();
    window.history.pushState(window.history.state, "", window.location.pathname + (s ? "?" + s : ""));
    window.scrollTo({ top: 0 });
  };
  if (legacyAccess && view !== "list") {
    const st = keys?.[view] ?? { connected: false, mask: null };
    return (
      <section className="mx-auto w-full min-w-0 max-w-[1000px] overflow-x-hidden" data-testid={"module-screen-" + view}>
        <BackButton onClick={() => open("list")} />
        <h2 className="mt-1 text-[20px] font-bold leading-tight tracking-tight sm:text-[22px]">
          {view === "heygen" ? "Видео с аватаром" : "Озвучка"}
        </h2>
        <p className="mt-1.5 max-w-[620px] text-[14px] leading-snug text-muted-foreground">
          {view === "heygen"
            ? "Говорящий аватар в кадре без съёмки: выбери аватар или своё фото, вставь текст и голос."
            : "Голоса твоего аккаунта для озвучки видео."}{" "}
          Модуль {MODULE_TITLE[view]}.
        </p>
        {st.connected && <ModuleBalanceLine id={view} balances={balances} lang={lang} className="mt-1.5 text-[13px] leading-snug text-foreground" />}
        <div className="mt-4 min-w-0 space-y-4">
          {keys === null ? (
            <ToolLoading />
          ) : (
            <ModuleConnect module={view} status={st} onChange={(s) => setKeys({ ...keys, [view]: s })} />
          )}
          {st.connected && view === "heygen" && (
            <Suspense fallback={<ToolLoading />}>
              <AvatarStudio canGenerate={canGenerate} elevenConnected={Boolean(keys?.elevenlabs.connected)} onConnectEleven={() => open("elevenlabs")} />
            </Suspense>
          )}
          {st.connected && view === "elevenlabs" && (
            <Suspense fallback={<ToolLoading />}>
              <ElevenVoices />
            </Suspense>
          )}
        </div>
      </section>
    );
  }
  return (
    <section
      aria-labelledby="modules-title"
      className="mx-auto w-full min-w-0 max-w-[1000px] overflow-x-hidden"
      data-testid="modules-section"
    >
      <header className="min-w-0">
        <h2 id="modules-title" className="text-[20px] font-bold leading-tight tracking-tight sm:text-[22px]">
          {c.title}
        </h2>
        <p className="mt-1.5 max-w-[620px] text-[14px] leading-snug text-muted-foreground">{c.lead}</p>
      </header>
      <div className="mt-4">
        <ModulesList zernioMock={zernioMock} keys={keys} balances={balances} productionLocked={!legacyAccess} onOpen={(id) => open(id)} />
      </div>
    </section>
  );
}

/** Вкладка Zernio в кабинете (?section=zernio): открывается кликом по карточке модуля, «Модули» - назад. */
export function ZernioSection({ onBack, backLabel }: { onBack?: () => void; backLabel?: string }) {
  const [zernioMock, setZernioMock] = useState<ZernioMockState | null>(null);
  useEffect(() => {
    setZernioMock(parseZernioMock(window.location.search));
  }, []);
  return <ZernioAccountsTab key={`zernio-tab-${zernioMock ?? "live"}`} initial={zernioMock} {...(onBack ? { onBack } : {})} {...(backLabel ? { backLabel } : {})} />;
}
