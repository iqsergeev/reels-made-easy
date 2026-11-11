import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { currentEmail } from "@/lib/auth";
import { Wordmark } from "@/components/Wordmark";
import { ThemeToggle } from "@/components/landing/PageControls";
import { AccountMenu } from "@/components/cabinet/AccountMenu";
import { PaymentBanner, type PaymentState } from "@/components/cabinet/PaymentBanner";
import { CabinetNav, CabinetTabBar } from "@/components/cabinet/CabinetNav";
import { OnboardStep } from "@/components/cabinet/OnboardStep";
import { StartStep } from "@/components/cabinet/StartStep";
import { BatchQueued } from "@/components/cabinet/BatchQueued";
import { MagicStep } from "@/components/cabinet/MagicStep";
import { MemesStep } from "@/components/cabinet/MemesStep";
import { BatchReady } from "@/components/cabinet/BatchReady";
import { AutopostOffer } from "@/components/cabinet/AutopostOffer";
import { AutopostCalendar } from "@/components/cabinet/AutopostCalendar";
import { CabinetSettings } from "@/components/cabinet/CabinetSettings";
import { currentPlan, DEMO_REELS, type Plan } from "@/lib/plan";
import {
  EMPTY_BRIEF,
  NICHES,
  PERIODS,
  batchSize,
  type Brief,
  type PeriodId,
  type Screen,
} from "@/lib/cabinet-content";

export const Route = createFileRoute("/_authenticated/cabinet")({
  head: () => ({
    meta: [
      { title: "Хитрые Reels — личный кабинет" },
      { property: "og:title", content: "Хитрые Reels — личный кабинет" },
      {
        property: "og:description",
        content: "Твоя ниша, подложки и партия Reels на выбранный период.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      {
        name: "description",
        content:
          "Загружаешь подложки — кабинет сам сортирует их, пишет хуки под твою нишу и монтирует партию Reels на выбранный период.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CabinetPage,
});

/** Один шаг прогресса «магии» в процентах и его интервал в миллисекундах. */
const PROGRESS_STEP = 3;
const PROGRESS_TICK = 160;

function CabinetPage() {
  const [screen, setScreen] = useState<Screen>("onboard");
  const [brief, setBrief] = useState<Brief>(EMPTY_BRIEF);
  const [period, setPeriod] = useState<PeriodId>("two");
  const [connected, setConnected] = useState(false);
  const [progress, setProgress] = useState(0);
  const [plan, setPlan] = useState<Plan>("demo");
  const [email, setEmail] = useState<string | null>(null);
  const [payment, setPayment] = useState<PaymentState>("none");
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopTimer = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  };

  useEffect(() => stopTimer, []);

  /** Возврат со страницы оплаты: подписку открывает вебхук, поэтому ждём его. */
  useEffect(() => {
    const result = new URLSearchParams(window.location.search).get("payment");
    if (!result) return;
    window.history.replaceState({}, "", window.location.pathname);
    if (result === "failed") {
      setPayment("failed");
      return;
    }
    if (result !== "success") return;
    setPayment("checking");
    let tries = 0;
    const id = setInterval(() => {
      tries += 1;
      void currentPlan().then((next) => {
        if (next === "active") {
          setPlan("active");
          setPayment("ok");
          clearInterval(id);
        } else if (tries >= 15) {
          setPayment("stuck");
          clearInterval(id);
        }
      });
    }, 2000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    let alive = true;
    void Promise.all([currentPlan(), currentEmail()]).then(([p, mail]) => {
      if (!alive) return;
      setPlan(p);
      setEmail(mail);
    });
    return () => {
      alive = false;
    };
  }, []);

  const go = (next: Screen) => {
    stopTimer();
    setScreen(next);
  };

  /** Монтаж партии: прогресс идёт сам и переключает экран на готовую партию. */
  const runMagic = () => {
    stopTimer();
    setProgress(0);
    setScreen("magic");
    timer.current = setInterval(() => {
      setProgress((prev) => {
        const next = prev + PROGRESS_STEP;
        if (next >= 100) {
          stopTimer();
          setScreen("done");
          return 100;
        }
        return next;
      });
    }, PROGRESS_TICK);
  };

  const patchBrief = (patch: Partial<Brief>) => setBrief((b) => ({ ...b, ...patch }));

  const activePeriod = PERIODS.find((p) => p.id === period) ?? PERIODS[1];
  const { total, backings, hooks } = batchSize(activePeriod);
  /** Сколько роликов человек получит на руки: в демо — три. */
  const delivered = plan === "active" ? total : Math.min(DEMO_REELS, total);
  const niche = NICHES.find((n) => n.id === brief.niche);
  const nicheLabel = niche?.label ?? "не выбрана";
  const briefLine = `обращение ${brief.tone === "ty" ? "на «ты»" : "на «вы»"}`;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-6 py-4">
        <Wordmark className="text-lg" />
        <div className="flex items-center gap-3">
          <span className="hidden text-[13px] text-muted-foreground sm:inline">
            Ниша: {nicheLabel}
          </span>
          <ThemeToggle />
          <AccountMenu />
        </div>
      </header>

      <div className="flex flex-col lg:flex-row lg:items-start">
        {screen !== "onboard" && <CabinetNav screen={screen} onGo={go} queueCount={delivered} />}

        <main className="min-w-0 max-w-[1080px] flex-1 px-6 pb-28 pt-8 lg:pb-16">
          <PaymentBanner state={payment} email={email} />
          {screen === "onboard" && (
            <OnboardStep
              brief={brief}
              onChange={patchBrief}
              onFinish={() => {
                if (!brief.niche) patchBrief({ niche: "expert" });
                go("start");
              }}
            />
          )}

          {screen === "start" && <StartStep onQueued={() => go("queued")} />}

          {screen === "queued" && <BatchQueued onNewBatch={() => go("start")} />}

          {screen === "magic" && <MagicStep progress={progress} total={delivered} hooks={hooks} />}

          {screen === "done" && (
            <BatchReady
              plan={plan}
              email={email}
              period={activePeriod}
              onPeriod={setPeriod}
              total={total}
              backings={backings}
              hooks={hooks}
              nicheLabel={nicheLabel}
              briefLine={briefLine}
              onCalendar={() => go("calendar")}
            />
          )}

          {screen === "memes" && <MemesStep plan={plan} nicheLabel={nicheLabel} />}

          {screen === "calendar" &&
            (connected ? (
              <AutopostCalendar onDisconnect={() => setConnected(false)} />
            ) : (
              <AutopostOffer onConnect={() => setConnected(true)} />
            ))}

          {screen === "settings" && (
            <CabinetSettings brief={brief} onChange={patchBrief} onSave={() => go("start")} />
          )}
        </main>
      </div>

      {screen !== "onboard" && <CabinetTabBar screen={screen} onGo={go} queueCount={delivered} />}
    </div>
  );
}
