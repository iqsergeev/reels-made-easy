import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowUpRight, CalendarDays } from "lucide-react";
import { Site } from "@/components/landing/site/Site";
import "@/components/landing/site/reading.css";
import { useLang } from "@/lib/i18n";
import { SubscriptionTiersSection } from "@/components/pricing/SubscriptionTiersSection";
import type {
  PublicCreditsPricingPayload,
  PublicPricingCategoryId,
  PublicPricingItem,
  PublicPricingUnit,
} from "@/lib/credits-pricing-catalog";

function unitLabel(unit: PublicPricingUnit, lang: "ru" | "en"): string {
  if (lang === "en") {
    switch (unit) {
      case "image":
        return "per 1 image";
      case "second":
        return "per 1 second";
      case "speech_second":
        return "per 1 sec of speech";
      case "reply":
        return "per reply";
    }
  }
  switch (unit) {
    case "image":
      return "за 1 изображение";
    case "second":
      return "за 1 секунду";
    case "speech_second":
      return "за 1 сек. речи";
    case "reply":
      return "за ответ";
  }
}

function creditsWord(n: number, lang: "ru" | "en"): string {
  if (lang === "en") return n === 1 ? "credit" : "credits";
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return "кредит";
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return "кредита";
  return "кредитов";
}

function formatPriceCell(item: PublicPricingItem, lang: "ru" | "en"): string {
  const prefix = item.unit === "reply" ? (lang === "en" ? "from " : "от ") : "";
  return `${prefix}${item.creditsPerUnit} ${creditsWord(item.creditsPerUnit, lang)}`;
}

export function CreditsPricingPage({ data }: { data: PublicCreditsPricingPayload }) {
  const { lang } = useLang();
  const en = lang === "en";
  const [filter, setFilter] = useState<PublicPricingCategoryId | "all">("all");

  const visibleCategories =
    filter === "all" ? data.categories : data.categories.filter((c) => c.id === filter);

  const filterButtons: Array<{ id: PublicPricingCategoryId | "all"; label: string }> = [
    { id: "all", label: en ? "All categories" : "Все разделы" },
    ...data.categories.map((c) => ({ id: c.id, label: c.title[lang] })),
  ];

  return (
    <Site>
      <style>{`
        /* Блок «Прайс моделей в кредитах» - обычный заголовок страницы, не липкая шапка сайта (.xr-site header). */
        .xr-site header.credits-pricing-hero {
          position: static;
          top: auto;
          z-index: auto;
          background: transparent;
          border-bottom: 0;
        }
        /* Телефон: таблица моделей в две колонки - модель и стоимость сверху, формат и единица под ними. */
        @media (max-width: 640px) {
          .credits-pricing-table-wrap {
            overflow-x: visible;
          }
          .credits-pricing-table,
          .credits-pricing-table tbody {
            display: block;
            width: 100%;
          }
          .credits-pricing-table thead {
            display: none;
          }
          .credits-pricing-table tbody tr {
            display: grid;
            grid-template-columns: minmax(0, 1fr) auto;
            column-gap: 12px;
            row-gap: 8px;
            align-items: start;
            padding: 14px 16px;
          }
          .credits-pricing-table tbody td {
            display: block;
            min-width: 0;
            padding: 0 !important;
            overflow-wrap: anywhere;
          }
          .credits-pricing-table tbody td:nth-child(1) {
            grid-column: 1;
            grid-row: 1;
          }
          .credits-pricing-table tbody td:nth-child(4) {
            grid-column: 2;
            grid-row: 1;
            text-align: right;
            white-space: nowrap;
          }
          .credits-pricing-table tbody td:nth-child(2) {
            grid-column: 1;
            grid-row: 2;
          }
          .credits-pricing-table tbody td:nth-child(3) {
            grid-column: 2;
            grid-row: 2;
            justify-self: end;
            align-self: center;
            padding-left: 0 !important;
            font-size: 12px;
            text-align: right;
          }
        }
      `}</style>
      <main className="wrap reading" style={{ maxWidth: 1020 }}>
        <div
          className="reading-crumbs"
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <Link to="/" className="reading-back">
            <ArrowLeft className="size-4" aria-hidden />
            {en ? "Back to home" : "На главную"}
          </Link>
          <Link to="/cabinet" className="reading-back" style={{ color: "#f5f5f5" }}>
            {en ? "Open cabinet" : "Перейти в кабинет"}
            <ArrowUpRight className="size-4" aria-hidden />
          </Link>
        </div>

        <header className="credits-pricing-hero" style={{ marginBottom: 32 }}>
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              padding: "6px 12px",
              borderRadius: 999,
              border: "1px solid var(--xr-line)",
              background: "var(--xr-card)",
              color: "var(--xr-sub)",
              fontSize: 13,
              marginBottom: 18,
            }}
            data-testid="pricing-as-of-badge"
          >
            <CalendarDays className="size-3.5" aria-hidden />
            <span>
              {en
                ? `Updated for ${data.asOfLabel.en} (MSK) · Refreshed daily`
                : `Актуально на ${data.asOfLabel.ru} (МСК) · Обновляется ежедневно`}
            </span>
          </div>

          <h1 className="reading-title">
            {en ? "Model pricing in credits" : "Прайс моделей в кредитах"}
          </h1>
          <p className="reading-lead">
            {en
              ? "Here you can check today's credit cost for every generation model in xReels. Prices refresh daily and match exact charges in your cabinet."
              : "Здесь ты можешь посмотреть актуальную стоимость генераций в кредитах на сегодня. Прайс обновляется каждый день и полностью совпадает со списанием в кабинете."}
          </p>
        </header>

        <SubscriptionTiersSection lang={lang} />

        <div
          role="tablist"
          aria-label={en ? "Model categories" : "Категории моделей"}
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 8,
            marginBottom: 32,
          }}
        >
          {filterButtons.map((btn) => {
            const active = filter === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(btn.id)}
                style={{
                  cursor: "pointer",
                  borderRadius: 999,
                  padding: "8px 16px",
                  fontSize: 14,
                  fontWeight: 500,
                  border: active ? "1px solid #f5f5f5" : "1px solid var(--xr-line)",
                  background: active ? "#f5f5f5" : "var(--xr-card)",
                  color: active ? "#0a0a0a" : "#f5f5f5",
                  transition: "background 150ms ease, color 150ms ease, border-color 150ms ease",
                }}
              >
                {btn.label}
              </button>
            );
          })}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 36 }}>
          {visibleCategories.map((cat) => (
            <section
              key={cat.id}
              data-testid={`pricing-category-${cat.id}`}
              style={{
                border: "1px solid var(--xr-line)",
                borderRadius: 20,
                background: "var(--xr-card)",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  padding: "20px 24px",
                  borderBottom: "1px solid var(--xr-line)",
                }}
              >
                <h2 style={{ fontSize: 22, fontWeight: 650, letterSpacing: "-0.03em" }}>
                  {cat.title[lang]}
                </h2>
                <p style={{ marginTop: 6, fontSize: 14, color: "var(--xr-sub)" }}>
                  {cat.subtitle[lang]}
                </p>
              </div>

              <div
                className="credits-pricing-table-wrap"
                style={{ width: "100%", overflowX: "auto" }}
              >
                <table
                  className="credits-pricing-table"
                  style={{
                    width: "100%",
                    borderCollapse: "collapse",
                    textAlign: "left",
                    fontSize: 14,
                  }}
                >
                  <thead>
                    <tr
                      style={{
                        borderBottom: "1px solid var(--xr-line)",
                        color: "var(--xr-sub)",
                        fontSize: 12,
                        textTransform: "uppercase",
                        letterSpacing: "0.04em",
                      }}
                    >
                      <th style={{ padding: "12px 24px", fontWeight: 500 }}>
                        {en ? "Model" : "Модель"}
                      </th>
                      <th style={{ padding: "12px 16px", fontWeight: 500 }}>
                        {en ? "Format" : "Формат"}
                      </th>
                      <th style={{ padding: "12px 16px", fontWeight: 500 }}>
                        {en ? "Billing unit" : "Единица"}
                      </th>
                      <th style={{ padding: "12px 24px", fontWeight: 500, textAlign: "right" }}>
                        {en ? "Cost" : "Стоимость"}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {cat.items.map((item, idx) => (
                      <tr
                        key={`${item.modelId}-${item.variant}`}
                        style={{
                          borderTop: idx === 0 ? "none" : "1px solid var(--xr-line)",
                        }}
                      >
                        <td style={{ padding: "14px 24px", fontWeight: 550 }}>
                          <div>{item.name}</div>
                          {item.note && (
                            <div
                              style={{
                                marginTop: 4,
                                fontSize: 12,
                                fontWeight: 400,
                                color: "var(--xr-sub)",
                              }}
                            >
                              {item.note[lang]}
                            </div>
                          )}
                          {item.billsInputVideo && (
                            <div
                              style={{
                                marginTop: 4,
                                fontSize: 12,
                                fontWeight: 400,
                                color: "var(--xr-sub)",
                              }}
                            >
                              {en
                                ? "When you attach a reference video, input video duration is billed too"
                                : "Если приложить видео-референс, учитывается также длина входного видео"}
                            </div>
                          )}
                        </td>
                        <td style={{ padding: "14px 16px", color: "var(--xr-sub)" }}>
                          <span
                            style={{
                              display: "inline-block",
                              padding: "3px 10px",
                              borderRadius: 999,
                              border: "1px solid var(--xr-line)",
                              fontSize: 12,
                              color: "#f5f5f5",
                            }}
                          >
                            {item.variant}
                          </span>
                        </td>
                        <td style={{ padding: "14px 16px", color: "var(--xr-sub)" }}>
                          {unitLabel(item.unit, lang)}
                        </td>
                        <td
                          style={{
                            padding: "14px 24px",
                            textAlign: "right",
                            whiteSpace: "nowrap",
                          }}
                        >
                          <div style={{ fontWeight: 650, fontSize: 15 }}>
                            {formatPriceCell(item, lang)}
                          </div>
                          {item.exampleDurationSec && item.exampleCredits !== undefined && (
                            <div style={{ marginTop: 2, fontSize: 12, color: "var(--xr-sub)" }}>
                              {en
                                ? `${item.exampleDurationSec}s = ${item.exampleCredits} cr.`
                                : `${item.exampleDurationSec} с = ${item.exampleCredits} кр.`}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </div>

        <section
          style={{
            marginTop: 36,
            padding: "20px 24px",
            borderRadius: 20,
            border: "1px solid var(--xr-line)",
            background: "var(--xr-card)",
            color: "var(--xr-sub)",
            fontSize: 14,
            lineHeight: 1.65,
          }}
        >
          <p style={{ color: "#f5f5f5", fontWeight: 600, marginBottom: 8 }}>
            {en ? "How credits are calculated" : "Как считаются кредиты"}
          </p>
          <p>
            {en
              ? `1 credit equals ${data.rubPerCredit} RUB. Before starting any generation in the cabinet, you always see the exact credit total for your chosen length and resolution. Fractional totals round up to a whole credit, and if a generation fails, credits return to your balance automatically.`
              : `1 кредит равен ${data.rubPerCredit} ₽. Перед запуском любой генерации в кабинете ты всегда видишь точную сумму в кредитах под выбранную длительность и разрешение. Дробный итог округляется до целого кредита, а при сбое генерации кредиты автоматически возвращаются на баланс.`}
          </p>
        </section>
      </main>
    </Site>
  );
}
