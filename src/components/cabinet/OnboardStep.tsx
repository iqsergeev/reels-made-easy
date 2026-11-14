import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Eyebrow } from "./ChoiceChip";
import { ProfileScanCard } from "./ProfileScanCard";
import type { Brief } from "@/lib/cabinet-content";
import { ABOUT_MAX, SITE_MAX, fallbackBrief, isInstagramUrl, normalizeSiteUrl } from "@/lib/brief-infer";
import { inferBrief } from "@/lib/brief.functions";
import { useLang } from "@/lib/i18n";
import { useT } from "@/lib/cabinet-i18n";

/** Что первый шаг отдаёт кабинету: бриф без кодового слова и режима. */
export type OnboardResult = Pick<Brief, "niche" | "product" | "audience" | "tone" | "about" | "site" | "notes">;

/**
 * Шаг 1: понять направление человека. Ровно два пути — скриншот Instagram
 * или пара слов о себе (+ сайт). Нишу, продукт, аудиторию и обращение
 * выводит сервис; ничего больше не спрашиваем.
 */
export function OnboardStep({ onDone }: { onDone: (result: OnboardResult) => void }) {
  const { lang } = useLang();
  const t = useT();
  const infer = useServerFn(inferBrief);
  const [about, setAbout] = useState("");
  const [site, setSite] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);

  async function submitAbout() {
    const text = about.trim();
    if (text.length < 2) return setError(t.onboard.errAbout);
    const url = site.trim() ? normalizeSiteUrl(site) : null;
    if (site.trim() && !url) return setError(t.onboard.errSite);
    if (isInstagramUrl(url)) return setError(t.onboard.instaLink);
    setError("");
    setBusy(true);
    try {
      const res = await infer({ data: { about: text, site: url ?? "", lang } });
      onDone({ ...res.brief, about: text, site: res.site ?? "" });
    } catch {
      // Сервер недоступен — не держим человека на шаге: разбор по ключевым словам.
      onDone({ ...fallbackBrief(text), about: text, site: url ?? "" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="max-w-[880px]">
      <Eyebrow>{t.onboard.eyebrow}</Eyebrow>
      <h1 className="mt-2 text-[24px] leading-tight sm:text-[28px]">{t.onboard.title}</h1>

      <div className="mt-6 grid items-stretch gap-3 md:grid-cols-[1fr_auto_1fr]">
        <ProfileScanCard
          disabled={busy}
          onBusy={setScanning}
          onDone={(scan) =>
            onDone({
              niche: scan.niche,
              product: scan.product,
              audience: scan.audience,
              tone: scan.tone,
              notes: scan.notes,
              about: "",
              site: "",
            })
          }
        />

        <div className="flex items-center justify-center text-sm text-muted-foreground" aria-hidden="true">
          {t.onboard.or}
        </div>

        <form
          className="flex flex-col rounded-lg border border-border bg-card p-5 shadow-card"
          onSubmit={(e) => {
            e.preventDefault();
            void submitAbout();
          }}
        >
          <label htmlFor="onboard-about" className="font-display text-[19px] font-semibold">
            {t.onboard.aboutTitle}
          </label>
          <Textarea
            id="onboard-about"
            value={about}
            maxLength={ABOUT_MAX}
            rows={3}
            placeholder={t.onboard.aboutPlaceholder}
            onChange={(e) => setAbout(e.target.value)}
            className="mt-3 text-base"
          />
          <Input
            type="text"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            aria-label={t.onboard.sitePlaceholder}
            value={site}
            maxLength={SITE_MAX}
            placeholder={t.onboard.sitePlaceholder}
            onChange={(e) => setSite(e.target.value)}
            className="mt-2 h-12 text-base"
          />
          <Button
            type="submit"
            variant="hero"
            size="xl"
            className="mt-4 w-full sm:w-auto sm:self-start"
            disabled={busy || scanning}
          >
            {busy ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <ArrowRight aria-hidden="true" />}
            {busy ? t.onboard.thinking : t.onboard.next}
          </Button>
          {error && (
            <p role="alert" className="mt-3 text-sm text-destructive">
              {error}
            </p>
          )}
        </form>
      </div>
    </section>
  );
}
