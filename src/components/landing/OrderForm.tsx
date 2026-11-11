import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { createLavaInvoice } from "@/lib/lava.functions";
import { PAY_METHODS, getPayMethod, type PayMethodId } from "@/lib/lava-methods";
import { cn } from "@/lib/utils";
import { useLang } from "@/lib/i18n";
import { useContent } from "@/lib/landing-content";

export function OrderForm() {
  const [offer, setOffer] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [news, setNews] = useState(false);
  const [loading, setLoading] = useState(false);
  const [method, setMethod] = useState<PayMethodId>("card_ru");
  const current = getPayMethod(method);
  const { lang } = useLang();
  const c = useContent();
  const en = lang === "en";
  const methods = en
    ? [...PAY_METHODS].sort(
        (a, b) => Number(a.lava.currency === "RUB") - Number(b.lava.currency === "RUB"),
      )
    : PAY_METHODS;
  useEffect(() => {
    setMethod(lang === "en" ? "card_foreign" : "card_ru");
  }, [lang]);
  const createInvoice = useServerFn(createLavaInvoice);

  useEffect(() => {
    const status = new URLSearchParams(window.location.search).get("payment");
    if (status === "success") toast.success(c.paySuccess);
    if (status === "failed") toast.error(c.payFailed);
  }, [c]);

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (loading) return;
        if (!offer || !privacy) {
          toast.error(c.consentMissing);
          return;
        }
        const fd = new FormData(e.currentTarget);
        setLoading(true);
        try {
          const res = await createInvoice({
            data: {
              name: String(fd.get("name") ?? ""),
              email: String(fd.get("email") ?? ""),
              origin: window.location.origin,
              method,
            },
          });
          if (res.ok) {
            window.location.href = res.paymentUrl;
            return;
          }
          toast.error(c.errors[res.error] ?? res.error);
        } catch {
          toast.error(c.checkInput);
        }
        setLoading(false);
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor="name">{c.name}</Label>
        <Input
          id="name"
          name="name"
          required
          maxLength={256}
          placeholder={c.namePh}
          className="h-12 rounded-xl bg-card"
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          name="email"
          type="email"
          required
          maxLength={255}
          placeholder="you@mail.ru"
          className="h-12 rounded-xl bg-card"
        />
        <p className="text-xs text-muted-foreground">
          {c.emailHint[0]}
          <b>{c.emailHint[1]}</b>
          {c.emailHint[2]}
        </p>
      </div>
      <fieldset className="space-y-2">
        <legend className="mb-1.5 text-sm font-medium">{c.payMethod}</legend>
        <div className="grid gap-2">
          {methods.map((m) => (
            <label
              key={m.id}
              className={cn(
                "flex cursor-pointer items-center gap-3 rounded-xl border bg-card px-4 py-3 transition-colors",
                method === m.id ? "border-foreground ring-1 ring-foreground" : "border-border",
              )}
            >
              <input
                type="radio"
                name="method"
                value={m.id}
                checked={method === m.id}
                onChange={() => setMethod(m.id)}
                className="size-4 accent-foreground"
              />
              <span className="flex-1">
                <span className="block text-sm font-semibold">{en ? m.labelEn : m.label}</span>
                <span className="block text-xs text-muted-foreground">
                  {en ? m.hintEn : m.hint}
                </span>
              </span>
              <span className="whitespace-nowrap text-sm font-semibold">{m.price}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <Button
        id="form-payment-button"
        type="submit"
        variant="hero"
        size="xl"
        className="w-full"
        disabled={loading}
      >
        {loading && <LoaderCircle aria-hidden="true" className="size-5 motion-safe:animate-spin" />}
        {loading ? c.redirecting : `${c.pay} ${current.price}`}
      </Button>
      <Dialog open={loading}>
        <DialogContent
          className="max-w-[calc(100%-2rem)] rounded-lg text-center sm:max-w-md [&>button]:hidden"
          onEscapeKeyDown={(event) => event.preventDefault()}
          onPointerDownOutside={(event) => event.preventDefault()}
          onInteractOutside={(event) => event.preventDefault()}
        >
          <LoaderCircle
            aria-hidden="true"
            className="mx-auto size-10 text-primary motion-safe:animate-spin"
          />
          <DialogTitle className="leading-snug tracking-normal">{c.dialogTitle}</DialogTitle>
          <DialogDescription className="leading-relaxed">{c.dialogText}</DialogDescription>
        </DialogContent>
      </Dialog>
      <div className="space-y-2.5 text-xs text-muted-foreground">
        {[
          {
            v: offer,
            set: setOffer,
            t: (
              <>
                {c.terms[0]}
                <Link
                  to="/oferta"
                  target="_blank"
                  className="underline underline-offset-2 hover:text-foreground"
                >
                  {c.terms[1]}
                </Link>
              </>
            ),
          },
          {
            v: privacy,
            set: setPrivacy,
            t: (
              <>
                {c.privacy[0]}
                <Link
                  to="/privacy"
                  target="_blank"
                  className="underline underline-offset-2 hover:text-foreground"
                >
                  {c.privacy[1]}
                </Link>
              </>
            ),
          },
          { v: news, set: setNews, t: c.news },
        ].map((c, i) => (
          <label key={i} className="flex cursor-pointer items-start gap-2">
            <Checkbox checked={c.v} onCheckedChange={(x) => c.set(x === true)} className="mt-0.5" />
            <span>{c.t}</span>
          </label>
        ))}
      </div>
    </form>
  );
}
