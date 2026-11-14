import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, Instagram, LoaderCircle, PenLine, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Eyebrow } from "./ChoiceChip";
import { ProfileScanCard } from "./ProfileScanCard";
import type { Brief } from "@/lib/cabinet-content";
import { ABOUT_MAX, SITE_MAX, fallbackBrief, isInstagramUrl, normalizeSiteUrl } from "@/lib/brief-infer";
import { inferBrief } from "@/lib/brief.functions";
import { finishInstagramConnect, startInstagramConnect } from "@/lib/instagram.functions";
import type { ConnectReturn } from "@/lib/instagram-connect";
import { useLang } from "@/lib/i18n";
import { useT } from "@/lib/cabinet-i18n";

/** Что первый шаг отдаёт кабинету: бриф без кодового слова и режима. */
export type OnboardResult = Pick<Brief, "niche" | "product" | "audience" | "tone" | "about" | "site" | "notes">;

const CARD = "flex flex-col rounded-lg border border-border bg-card p-5 shadow-card";

/**
 * Шаг 1: три равных пути, любой ведёт дальше, и «Пропустить».
 * 1) Подключить Instagram (OAuth Zernio: пароль вводится только у Instagram),
 * 2) скриншот профиля, 3) пара слов о себе + сайт.
 */
export function OnboardStep({
  onDone,
  onSkip,
  igReturn = null,
}: {
  onDone: (result: OnboardResult) => void;
  onSkip: () => void;
  /** Вернулись с OAuth Instagram (из онбординга): подключено или ошибка. */
  igReturn?: ConnectReturn | null;
}) {
  const { lang } = useLang();
  const t = useT();
  const infer = useServerFn(inferBrief);
  const startConnect = useServerFn(startInstagramConnect);
  const finishConnect = useServerFn(finishInstagramConnect);
  const [about, setAbout] = useState("");
  const [site, setSite] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [ig, setIg] = useState<"idle" | "opening" | "reading" | "error">(
    igReturn ? (igReturn.ok ? "reading" : "error") : "idle",
  );
  const finished = useRef(false);
  const locked = busy || scanning || ig === "opening" || ig === "reading";

  // Вернулись с Instagram: сохраняем аккаунт и разбираем нишу по его данным.
  useEffect(() => {
    if (!igReturn?.ok || finished.current) return;
    finished.current = true;
    const handle = igReturn.username ? `@${igReturn.username}` : "Instagram";
    void finishConnect({ data: { accountId: igReturn.accountId, lang } })
      .then((res) => {
        if (!res.ok) return setIg("error");
        const brief = res.brief ?? fallbackBrief(res.about || handle);
        onDone({ ...brief, about: res.about || handle, site: "" });
      })
      .catch(() => setIg("error"));
  }, [igReturn, finishConnect, lang, onDone]);

  async function connect() {
    setIg("opening");
    try {
      const res = await startConnect({ data: { origin: window.location.origin, from: "onboard" } });
      if (!res.ok) return setIg("error");
      window.location.assign(res.url);
    } catch {
      setIg("error");
    }
  }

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
    <section className="max-w-[1000px]">
      <Eyebrow>{t.onboard.eyebrow}</Eyebrow>
      <h1 className="mt-2 text-[28px] leading-tight sm:text-[32px]">{t.onboard.title}</h1>
      <p className="mt-2 text-muted-foreground">{t.onboard.subtitle}</p>

      <div className="mt-6 grid items-stretch gap-3 md:grid-cols-3">
        <section aria-label={t.onboard.igTitle} className={CARD}>
          <div className="flex items-center gap-2 font-display text-[19px] font-semibold">
            <Instagram className="size-5 text-brand" aria-hidden="true" />
            {t.onboard.igTitle}
          </div>
          <div className="mt-auto pt-4">
            <Button
              variant="hero"
              size="xl"
              className="w-full"
              disabled={locked}
              onClick={() => void connect()}
            >
              {ig === "opening" || ig === "reading" ? (
                <LoaderCircle className="animate-spin" aria-hidden="true" />
              ) : ig === "error" ? (
                <RotateCcw aria-hidden="true" />
              ) : (
                <Instagram aria-hidden="true" />
              )}
              {ig === "opening" ? t.onboard.igOpening : ig === "reading" ? t.onboard.igReading : t.onboard.igConnect}
            </Button>
            {ig === "error" && (
              <p role="alert" className="mt-3 text-sm text-destructive">
                {t.onboard.igError}
              </p>
            )}
          </div>
        </section>

        <ProfileScanCard
          disabled={locked && !scanning}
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

        <form
          className={CARD}
          onSubmit={(e) => {
            e.preventDefault();
            void submitAbout();
          }}
        >
          <label htmlFor="onboard-about" className="flex items-center gap-2 font-display text-[19px] font-semibold">
            <PenLine className="size-5 text-brand" aria-hidden="true" />
            {t.onboard.aboutTitle}
          </label>
          <Textarea
            id="onboard-about"
            value={about}
            maxLength={ABOUT_MAX}
            rows={2}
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
          <div className="mt-auto pt-4">
            <Button type="submit" variant="hero" size="xl" className="w-full" disabled={locked}>
              {busy ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <ArrowRight aria-hidden="true" />}
              {busy ? t.onboard.thinking : t.onboard.next}
            </Button>
            {error && (
              <p role="alert" className="mt-3 text-sm text-destructive">
                {error}
              </p>
            )}
          </div>
        </form>
      </div>

      <div className="mt-5 flex justify-center md:justify-end">
        <Button variant="ghost" size="lg" disabled={locked} onClick={onSkip}>
          {t.onboard.skip}
          <ArrowRight aria-hidden="true" />
        </Button>
      </div>
    </section>
  );
}
