/** Стенд: панель «Автопилот» из «Медиаплана» с тумблером «Публиковать сам». Без бэкенда. ?publish=1&missing=account|key|subscription&theme=light */
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "@/styles.css";
import { AutopilotSheet } from "@/components/cabinet/AutopilotSheet";
import { AutopilotDot } from "@/components/cabinet/AutopilotDot";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";
import type { AutopilotPublishMissing } from "@/lib/autopilot-publish";

const q = new URLSearchParams(location.search);
if (q.get("theme") === "dark") document.documentElement.setAttribute("data-theme", "dark");

function App() {
  const [publish, setPublish] = useState(q.get("publish") === "1");
  const missing = (q.get("missing") as AutopilotPublishMissing) || null;
  const [open, setOpen] = useState(true);
  const state = {
    enabled: true,
    available: true,
    locked: false,
    tomorrowReady: 2,
    tomorrowNeeded: 3,
    shortage: false,
    planOnly: true,
    publish,
    publishMissing: missing,
    onToggle: () => undefined,
  };
  return (
    <div className="min-h-screen p-4">
      <h1 className="text-[22px] font-semibold">Медиаплан</h1>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setOpen(true)} className="inline-flex h-11 items-center gap-2 rounded-full border border-border px-4">
          Автопилот <AutopilotDot on className="ml-0.5" />
        </button>
        <span data-testid="mediaplan-autopilot-status" className="inline-flex min-h-9 items-center gap-2 rounded-full border border-emerald-500/50 bg-emerald-500/10 px-3 text-[13px] font-semibold text-emerald-700 dark:text-emerald-300">
          <AutopilotDot on />
          {publish ? ru.mediaplan.autopilotStatusPublishing : ru.mediaplan.autopilotStatusOn}
        </span>
      </div>
      <AutopilotSheet
        open={open}
        onClose={() => setOpen(false)}
        state={state}
        onToggle={() => undefined}
        onOpenPlan={() => alert("plan")}
        onTogglePublish={(next) => setPublish(next)}
        onConnectAccount={() => alert("connect")}
      />
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <LangProvider initialLang="ru" initialSource="saved">
    <App />
  </LangProvider>,
);
