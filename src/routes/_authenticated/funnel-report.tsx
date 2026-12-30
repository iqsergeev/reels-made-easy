import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { BootHold } from "@/components/cabinet/BootLoader";
import { Wordmark } from "@/components/Wordmark";
import { getFunnelReport } from "@/lib/funnel.functions";

type FunnelReport = Record<string, unknown>;

export const Route = createFileRoute("/_authenticated/funnel-report")({
  ssr: false,
  pendingComponent: BootHold,
  head: () => ({
    meta: [{ title: "xReels - отчёт по воронке" }, { name: "robots", content: "noindex" }],
  }),
  component: FunnelReportPage,
});

type Row = {
  key?: string;
  day?: string;
  registered?: number;
  activated?: number;
  paid?: number;
  visits?: number;
};

const TOOL: Record<string, string> = {
  backings: "Подложки",
  scenario: "Сценарные ролики",
  cuts: "Нарезки",
  yapping: "Япинг",
  story: "Сюжетные ролики",
  templates: "Видео по шаблону",
  carousel: "Карусели",
  images: "Картинки",
  generation: "Генерация видео",
  unknown: "не определён",
};
const LANG: Record<string, string> = { ru: "Русский", en: "Английский", unknown: "не определён" };
const SRC: Record<string, string> = {
  unknown: "не определён",
  direct: "прямой заход",
  referral: "по приглашению",
};

function label(kind: "tool" | "lang" | "src", k: string | undefined): string {
  const key = k ?? "unknown";
  if (kind === "tool") return TOOL[key] ?? key;
  if (kind === "lang") return LANG[key] ?? key;
  return SRC[key] ?? key;
}

function num(v: unknown): string {
  if (v === null || v === undefined) return "нет данных";
  return String(v);
}

function fmtDate(v: unknown): string {
  if (!v || typeof v !== "string") return "ещё не начался";
  return (
    new Date(v).toLocaleString("ru-RU", {
      timeZone: "Europe/Moscow",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }) + " МСК"
  );
}

const PERIODS = [
  { id: "7", label: "7 дней", days: 7 },
  { id: "30", label: "30 дней", days: 30 },
  { id: "all", label: "Всё время", days: 0 },
] as const;

function FunnelReportPage() {
  const [state, setState] = useState<"loading" | "denied" | "error" | "ok">("loading");
  const [report, setReport] = useState<FunnelReport | null>(null);
  const [period, setPeriod] = useState<(typeof PERIODS)[number]["id"]>("all");
  const [includeTest, setIncludeTest] = useState(false);

  const load = useCallback(async () => {
    setState("loading");
    const p = PERIODS.find((x) => x.id === period)!;
    const from = p.days ? new Date(Date.now() - p.days * 86_400_000).toISOString() : null;
    try {
      const r = await getFunnelReport({ data: { from, to: null, includeTest } });
      if (!r.allowed) {
        setState("denied");
        return;
      }
      if (!r.reportJson) {
        setState("error");
        return;
      }
      setReport(JSON.parse(r.reportJson) as FunnelReport);
      setState("ok");
    } catch {
      setState("denied");
    }
  }, [period, includeTest]);

  useEffect(() => {
    void load();
  }, [load]);

  if (state === "loading" && !report) return <BootHold />;

  const s = (report?.["summary"] ?? {}) as Record<string, unknown>;
  const per = (report?.["period"] ?? {}) as Record<string, unknown>;
  const rows = (k: string) => ((report?.[k] ?? []) as Row[]) ?? [];

  return (
    <div
      data-testid="funnel-report"
      className="flex min-h-[100dvh] min-w-0 flex-col overflow-x-hidden bg-background text-foreground"
    >
      <header className="min-w-0 border-b border-border px-4 py-3 sm:px-6">
        <div className="mx-auto flex min-w-0 max-w-[1100px] flex-wrap items-center gap-x-4 gap-y-2">
          <Wordmark className="text-lg" />
          <h1 className="text-lg font-semibold">Отчёт по воронке</h1>
          <Link
            to="/cabinet"
            className="text-sm font-semibold underline underline-offset-2 sm:ml-auto"
          >
            В кабинет
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full min-w-0 max-w-[1100px] px-4 pb-10 pt-4 sm:px-6">
        {state === "denied" && (
          <p data-testid="funnel-denied" className="text-sm text-muted-foreground">
            Этот отчёт доступен только по отдельному доступу на чтение.
          </p>
        )}
        {state === "error" && (
          <p className="text-sm text-muted-foreground">
            Отчёт сейчас недоступен. Попробуй обновить страницу позже.
          </p>
        )}
        {report && state !== "denied" && (
          <div className="min-w-0 space-y-6">
            <p className="text-sm text-muted-foreground">
              Только сводные числа, без личных данных. Доступ только на чтение. Учёт источников
              начат: {fmtDate(report["tracking_since"])}. Тестовые аккаунты, администраторы и дубли
              исключены.
            </p>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              {PERIODS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPeriod(p.id)}
                  aria-pressed={period === p.id}
                  className={
                    "rounded-full border px-3 py-1.5 text-sm font-semibold " +
                    (period === p.id
                      ? "border-foreground bg-foreground text-background"
                      : "border-border bg-card")
                  }
                >
                  {p.label}
                </button>
              ))}
              <label className="ml-auto flex items-center gap-2 text-sm text-muted-foreground">
                <input
                  type="checkbox"
                  checked={includeTest}
                  onChange={(e) => setIncludeTest(e.target.checked)}
                />
                Показать с тестовыми
              </label>
            </div>

            <Section title="Сводка за всё время">
              <Cards
                items={[
                  ["Подтверждённые регистрации", s["registered_total"]],
                  ["Новые за 7 дней", s["registered_7d"]],
                  ["Новые за 30 дней", s["registered_30d"]],
                  ["Платящие (фактические оплаты)", s["paid_total"]],
                  ["Активные за 7 дней", s["active_7d"]],
                  ["Активные за 30 дней", s["active_30d"]],
                  ["Первая успешная сборка", s["activated_total"]],
                  ["Скачали или назначили публикацию", s["exported_total"]],
                  ["Пришли по приглашению", s["referred_total"]],
                  ["Переходы по ссылкам приглашений", s["referral_clicks_total"]],
                  ["Визиты с начала учёта", s["visits_total"]],
                  ["Не подтвердили почту", s["unconfirmed_total"]],
                ]}
              />
              <p className="mt-2 text-xs text-muted-foreground">
                Исключено: тестовых и админских аккаунтов - {num(s["excluded_test"])}, дублей -{" "}
                {num(s["excluded_duplicate"])}. Активный - заходил или запускал платную операцию за
                период. Возвраты оплат: нет данных.
              </p>
            </Section>

            <Section title="Путь пользователя за выбранный период">
              <Cards
                items={[
                  ["Визит", per["visits"]],
                  ["Регистрация", per["registered"]],
                  ["Первая успешная сборка", per["activated"]],
                  ["Просмотр или сохранение результата", per["viewed_or_saved"]],
                  ["Скачивание или назначение", per["exported"]],
                  ["Повторная сборка", per["repeated"]],
                  ["Оплата", per["paid"]],
                  ["Была неудачная сборка", per["failed_build_users"]],
                ]}
              />
              <p className="mt-2 text-xs text-muted-foreground">
                Период считается по дате регистрации. Каждый шаг - один раз на пользователя.
                Просмотр результата и скачивание записываются с начала учёта; раньше скачивание
                видно только по назначенным и опубликованным роликам.
              </p>
            </Section>

            <Table
              title="По дням регистрации"
              head={["День", "Регистрации", "Первая сборка", "Оплата"]}
              rows={rows("by_day").map((r) => [
                r.day ?? "",
                num(r.registered),
                num(r.activated),
                num(r.paid),
              ])}
            />
            <Table
              title="По языку"
              head={["Язык", "Регистрации", "Первая сборка", "Оплата"]}
              rows={rows("by_lang").map((r) => [
                label("lang", r.key),
                num(r.registered),
                num(r.activated),
                num(r.paid),
              ])}
            />
            <Table
              title="По источнику"
              head={["Источник", "Регистрации", "Первая сборка", "Оплата"]}
              rows={rows("by_source").map((r) => [
                label("src", r.key),
                num(r.registered),
                num(r.activated),
                num(r.paid),
              ])}
            />
            <Table
              title="По метке источника"
              head={["Метка источника", "Регистрации", "Первая сборка", "Оплата"]}
              rows={rows("by_utm_source").map((r) => [
                label("src", r.key),
                num(r.registered),
                num(r.activated),
                num(r.paid),
              ])}
            />
            <Table
              title="По кампании"
              head={["Кампания", "Регистрации", "Первая сборка", "Оплата"]}
              rows={rows("by_utm_campaign").map((r) => [
                label("src", r.key),
                num(r.registered),
                num(r.activated),
                num(r.paid),
              ])}
            />
            <Table
              title="По партнёру"
              head={["Партнёр", "Регистрации", "Первая сборка", "Оплата"]}
              rows={rows("by_partner").map((r) => [
                r.key === "referral" ? "по приглашению" : "не определён",
                num(r.registered),
                num(r.activated),
                num(r.paid),
              ])}
            />
            <Table
              title="По инструменту первой сборки"
              head={["Инструмент", "Пользователи", "Первая сборка", "Оплата"]}
              rows={rows("by_tool").map((r) => [
                label("tool", r.key),
                num(r.registered),
                num(r.activated),
                num(r.paid),
              ])}
            />
            <Table
              title="Визиты по источнику"
              head={["Источник", "Визиты"]}
              rows={rows("visits_by_source").map((r) => [label("src", r.key), num(r.visits)])}
              empty="нет данных - учёт визитов ещё не начался"
            />
          </div>
        )}
      </main>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="min-w-0">
      <h2 className="mb-2 text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Cards({ items }: { items: [string, unknown][] }) {
  return (
    <div className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
      {items.map(([k, v]) => (
        <div key={k} className="min-w-0 rounded-xl border border-border bg-card p-3">
          <div className="text-xs text-muted-foreground">{k}</div>
          <div className="mt-1 break-words text-lg font-semibold">{num(v)}</div>
        </div>
      ))}
    </div>
  );
}

function Table({
  title,
  head,
  rows,
  empty,
}: {
  title: string;
  head: string[];
  rows: string[][];
  empty?: string;
}) {
  return (
    <Section title={title}>
      <div className="min-w-0 overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-0 text-left text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr>
              {head.map((h) => (
                <th key={h} className="px-3 py-2 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td className="px-3 py-2 text-muted-foreground" colSpan={head.length}>
                  {empty ?? "нет данных"}
                </td>
              </tr>
            )}
            {rows.map((r, i) => (
              <tr key={i} className="border-t border-border">
                {r.map((c, j) => (
                  <td key={j} className="break-words px-3 py-2">
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  );
}
