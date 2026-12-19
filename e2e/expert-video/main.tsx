import { createRoot } from "react-dom/client";
import "@/styles.css";
import { LangProvider } from "@/lib/i18n";
import { ProductionFlowHeader, ProductionKindsGrid } from "@/components/cabinet/ProductionKindsGrid";
import { ExpertVideoStudio } from "@/components/cabinet/ExpertVideoStudio";

const params = new URLSearchParams(location.search);
const theme = params.get("theme") === "dark" ? "dark" : "light";
const view = params.get("view") === "expert" ? "expert" : "formats";
document.documentElement.dataset["theme"] = theme;
document.documentElement.lang = "ru";

function App() {
  return (
    <LangProvider initialLang="ru" initialSource="saved">
      <div className="min-h-dvh bg-background px-4 py-5 text-foreground">
        <div className="mx-auto w-full max-w-[1080px] min-w-0">
          {view === "expert" ? (
            <>
              <ProductionFlowHeader title="Экспертное видео" onBack={() => undefined} />
              <ExpertVideoStudio preview />
            </>
          ) : (
            <>
              <h1 className="text-[22px] font-bold leading-tight lg:text-[28px]">Контент-завод</h1>
              <ProductionKindsGrid onPick={() => undefined} waiting={2} legacyAccess yapingAccess />
            </>
          )}
        </div>
      </div>
    </LangProvider>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
