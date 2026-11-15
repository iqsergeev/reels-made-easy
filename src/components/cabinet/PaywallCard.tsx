import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { createLavaInvoice } from "@/lib/lava.functions";
import { PAY_METHODS, getPayMethod, type PayMethodId } from "@/lib/lava-methods";
import { SELLER, SELLER_LINE } from "@/lib/legal";
import { useLang } from "@/lib/i18n";
import { useT } from "@/lib/cabinet-i18n";

/** Способы, которые показываем в кабинете. Остальные остаются на лендинге. */
const METHODS: PayMethodId[] = ["card_ru", "sbp", "card_foreign"];

export function PaywallCard({ email, total }: { email: string | null; total: number }) {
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
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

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
    if (result.ok) {
      window.location.href = result.paymentUrl;
      return;
    }
    setBusy(false);
    setError(t.serverError(result.error));
  }

  return (
    <section
      id="paywall"
      aria-label={t.paywall.aria}
      className="mt-7 max-w-[760px] rounded-xl border border-peach/60 bg-accent p-6"
    >
      <h2 className="text-[20px]">{t.paywall.title}</h2>
      <p className="mt-3 text-sm font-semibold">{t.paywall.subscriptionLabel}</p>
      <div className="mt-1 font-display text-[28px] font-bold">
        {price}{" "}
        <span className="font-sans text-[15px] font-medium text-muted-foreground">
          {t.paywall.perMonth}
        </span>
      </div>

      <ul className="mt-4 space-y-2 text-sm">
        {t.paywall.includes(total).map((item) => (
          <li key={item} className="flex gap-2">
            <span
              className="mt-[7px] size-1.5 shrink-0 rounded-full bg-foreground/70"
              aria-hidden="true"
            />
            <span>{item}</span>
          </li>
        ))}
      </ul>

      <div className="mt-4 rounded-lg border border-border bg-card/80 px-4 py-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <div className="text-sm font-semibold">{t.paywall.addonTitle}</div>
          <div className="whitespace-nowrap text-sm font-semibold">
            {t.autopost.price}{" "}
            <span className="font-medium text-muted-foreground">{t.autopost.perMonth}</span>
          </div>
        </div>
        <p className="mt-1 text-[13px] text-muted-foreground">{t.paywall.addonNote}</p>
      </div>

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
          {t.paywall.agreeStart}
          <Link
            to="/oferta"
            target="_blank"
            className="underline underline-offset-2 hover:text-foreground"
          >
            {t.paywall.offer}
          </Link>
          ,{" "}
          <Link
            to="/privacy"
            target="_blank"
            className="underline underline-offset-2 hover:text-foreground"
          >
            {t.paywall.privacy}
          </Link>
          {t.paywall.agreeEnd(price)}
        </span>
      </label>

      {error && (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {error}
        </p>
      )}

      <Button variant="hero" size="xl" className="mt-5" onClick={() => void pay()} disabled={busy}>
        {busy && <LoaderCircle className="animate-spin" />}
        {busy ? t.paywall.opening : t.paywall.subscribeFor(price)}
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
