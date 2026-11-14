import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { createLavaInvoice } from "@/lib/lava.functions";
import { PAY_METHODS, type PayMethodId } from "@/lib/lava-methods";
import { SUBSCRIPTION_PRICE } from "@/lib/plan";
import { SELLER, SELLER_LINE } from "@/lib/legal";
import { reelWord } from "@/lib/cabinet-content";

/** Способы, которые показываем в кабинете. Остальные остаются на лендинге. */
const METHODS: PayMethodId[] = ["card_ru", "sbp", "card_foreign"];

/** По этим способам списывают рубли, по остальным — валюту оферты lava.top. */
const RUBLE_METHODS: PayMethodId[] = ["card_ru", "sbp"];

export function PaywallCard({ email, total }: { email: string | null; total: number }) {
  const createInvoice = useServerFn(createLavaInvoice);
  const [method, setMethod] = useState<PayMethodId>("card_ru");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const inRubles = RUBLE_METHODS.includes(method);
  const [error, setError] = useState("");

  async function pay() {
    if (!agreed) {
      setError("Подтверди согласие с условиями и ежемесячным списанием");
      return;
    }
    if (!email) {
      setError("Не видим почту аккаунта. Обнови страницу и попробуй ещё раз.");
      return;
    }
    setError("");
    setBusy(true);
    const result = await createInvoice({
      data: {
        email,
        name: email.split("@")[0] || "Клиент",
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
    setError(result.error);
  }

  return (
    <section
      id="paywall"
      aria-label="Полный доступ"
      className="mt-7 max-w-[760px] rounded-xl border border-peach/60 bg-accent p-6"
    >
      <h2 className="text-[20px]">Открыть полный доступ</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        Партия целиком — {total} {reelWord(total)} без водяного знака, новые партии каждую неделю и
        календарь автопубликации.
      </p>

      <div className="mt-4 font-display text-[28px] font-bold">
        {inRubles ? SUBSCRIPTION_PRICE : "Оплата в валюте"}{" "}
        <span className="font-sans text-[15px] font-medium text-muted-foreground">
          {inRubles ? "в месяц" : "— сумму покажем на странице оплаты"}
        </span>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {METHODS.map((id) => {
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
              {m.label}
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
          Согласен с{" "}
          <Link
            to="/oferta"
            target="_blank"
            className="underline underline-offset-2 hover:text-foreground"
          >
            офертой
          </Link>
          ,{" "}
          <Link
            to="/privacy"
            target="_blank"
            className="underline underline-offset-2 hover:text-foreground"
          >
            политикой конфиденциальности
          </Link>{" "}
          и ежемесячным списанием 1 590 ₽. Отменить можно в любой момент.
        </span>
      </label>

      {error && (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {error}
        </p>
      )}

      <Button variant="hero" size="xl" className="mt-5" onClick={() => void pay()} disabled={busy}>
        {busy && <LoaderCircle className="animate-spin" />}
        {busy ? "Открываем оплату…" : "Оформить подписку"}
      </Button>

      <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
        Продавец: {SELLER_LINE} ·{" "}
        <a href={`mailto:${SELLER.email}`} className="underline underline-offset-2">
          {SELLER.email}
        </a>
      </p>
    </section>
  );
}
