import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";

export function OrderForm() {
  const [offer, setOffer] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [news, setNews] = useState(false);

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!offer || !privacy) {
          toast.error("Подтверди согласие с офертой и обработкой данных");
          return;
        }
        toast.success("Заявка принята! Доступ придёт на почту.");
        (e.target as HTMLFormElement).reset();
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor="name">Имя</Label>
        <Input id="name" name="name" required placeholder="Как к тебе обращаться" className="h-12 rounded-xl bg-card" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          name="email"
          type="email"
          required
          placeholder="you@mail.ru"
          className="h-12 rounded-xl bg-card"
        />
        <p className="text-xs text-muted-foreground">
          Доступ придёт на этот ящик — <b>проверь правильность почты</b> и папку «Спам».
        </p>
      </div>
      <Button type="submit" variant="hero" size="xl" className="w-full">
        Оплатить 1 590 ₽
      </Button>
      <div className="space-y-2.5 text-xs text-muted-foreground">
        {[
          { v: offer, set: setOffer, t: "Я согласен с условиями договора оферты" },
          { v: privacy, set: setPrivacy, t: "Я согласен на обработку персональных данных" },
          { v: news, set: setNews, t: "Даю согласие на получение информационных рассылок" },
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
