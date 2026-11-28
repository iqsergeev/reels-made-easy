import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { LoaderCircle } from "lucide-react";
import { Button, cabinetCtaClass } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { createLavaInvoice } from "@/lib/lava.functions";
import { PAY_METHODS, SUBSCRIPTION_PAY_METHOD_IDS, getPayMethod, type PayMethodId } from "@/lib/lava-methods";
import { SELLER, SELLER_LINE } from "@/lib/legal";
import { useLang } from "@/lib/i18n";
import { useT } from "@/lib/cabinet-i18n";
import { YOUTUBE_CUTS_ENABLED, visiblePaywallIncludes } from "@/lib/features";

/** Подписка lava.top - только карта: СБП для подписок не работает. */
const METHODS: readonly PayMethodId[] = SUBSCRIPTION_PAY_METHOD_IDS;

export function PaywallCard({
  email,
  total,
  className,
  compact = false,
}: {
  email: string | null;
  total: number;
  className?: string;
  /** В чате: без своего заголовка и отступа сверху - карточка стоит сообщением. */
  compact?: boolean;
}) {
  const { lang } = useLang();
  const t = useT();
  const createInvoice = useServerFn(createLavaInvoice);
  const [method, setMethod] = useState<PayMethodId>(lang === "en" ? "card_foreign" : "card_ru");
  // Как на лендинге: на английском сначала зарубежная карта и цена в долларах.
  useEffect(() => {
    setMethod(lang === "en" ? "card_foreign" : "card_ru");
  }, [lang]);
  const methods = lang === "en" ? [...METHODS].reverse() : METHODS;
  const price = getPayMethod(method).price;
  // Цена не должна рваться на «1» и «590 ₽» при переносе строки.
  const priceNoWrap = price.replace(/ /g, "\u00a0");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Счёт через API не создался: страница оплаты оффера, на ней нужно указать почту аккаунта.
  const [direct, setDirect] = useState<string | null>(null);

  async function pay() {
    if (!agreed) {
      setError(t.paywall.errAgree);
      return;
    }
    if (!email) {
      setError(t.paywall.errEmail);
      return;
    }
    setError("");
    setBusy(true);
    const result = await createInvoice({
      data: {
        email,
        name: email.split("@")[0] || t.paywall.customer,
        origin: window.location.origin,
        method,
        kind: "subscription",
      },
    });
    if (result.ok && result.direct) {
      setBusy(false);
      setDirect(result.paymentUrl);
      return;
    }
    if (result.ok) {
      window.location.href = result.paymentUrl;
      return;
    }
    setBusy(false);
    setError(t.serverError(result.error));
  }

  return (
    <section
      id={compact ? undefined : "paywall"}
      aria-label={t.paywall.aria}
      data-testid="paywall-card"
      className={cn(
        compact
          ? "rounded-2xl border border-border bg-card p-4 sm:p-5"
          : "mt-7 max-w-[760px] rounded-xl border border-peach/60 bg-accent p-6",
        className,
      )}
    >
      {!compact && <h2 className="text-[20px]">{t.paywall.title}</h2>}
      <p className={cn("text-sm font-semibold", !compact && "mt-3")}>{t.paywall.subscriptionLabel}</p>
      <div className="mt-1 font-display text-[28px] font-bold">
        {price}{" "}
        <span className="font-sans text-[15px] font-medium text-muted-foreground">
          {t.paywall.perMonth}
        </span>
      </div>

      <ul className="mt-4 space-y-2 text-sm">
        {visiblePaywallIncludes(t.paywall.includes(total)).map((item) => (
          <li key={item} className="flex gap-2">
            <span
              className="mt-[7px] size-1.5 shrink-0 rounded-full bg-foreground/70"
              aria-hidden="true"
            />
            <span>{item}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[13px] leading-snug text-muted-foreground" data-testid="paywall-includes-note">
        {YOUTUBE_CUTS_ENABLED ? t.paywall.includesNote : t.paywall.includesNoteNoCuts}
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        {methods.map((id) => {
          const m = PAY_METHODS.find((x) => x.id === id);
          if (!m) return null;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={method === id}
              onClick={() => setMethod(id)}
              className={cn(
                "min-h-10 cursor-pointer rounded-full border-2 px-4 text-sm font-semibold transition-colors",
                method === id
                  ? "border-peach text-foreground"
                  : "border-border text-muted-foreground hover:border-input",
              )}
            >
              {lang === "en" ? m.labelEn : m.label}
            </button>
          );
        })}
      </div>

      <label className="mt-4 flex items-start gap-3 text-[13px] text-muted-foreground">
        <Checkbox
          checked={agreed}
          onCheckedChange={(v) => setAgreed(v === true)}
          className="mt-0.5"
        />
        <span>
          {/* Оферта и политика в кабинете только в «Аккаунт» → «Документы». */}
          {t.paywall.agree(priceNoWrap)}
        </span>
      </label>

      {direct && email && (
        <div role="status" data-testid="paywall-direct" className="mt-4 rounded-xl border border-border bg-background p-3 text-sm">
          <p>{t.paywall.direct(email)}</p>
          <a
            href={direct}
            data-testid="paywall-direct-go"
            className="mt-3 inline-flex h-10 items-center justify-center rounded-xl bg-foreground px-4 text-[14px] font-semibold text-background transition-opacity hover:opacity-90"
          >
            {t.paywall.directGo}
          </a>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {error}
        </p>
      )}

      <Button variant="hero" size="xl" className={`mt-5 sm:w-auto ${cabinetCtaClass}`} onClick={() => void pay()} disabled={busy}>
        {busy && <LoaderCircle className="animate-spin" />}
        {busy ? t.paywall.opening : t.paywall.subscribeFor(priceNoWrap)}
      </Button>

      <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
        {t.paywall.seller} {SELLER_LINE} ·{" "}
        <a href={`mailto:${SELLER.email}`} className="underline underline-offset-2">
          {SELLER.email}
        </a>
      </p>
    </section>
  );
}
