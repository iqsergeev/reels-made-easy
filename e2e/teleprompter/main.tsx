import { useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ProductionStart,
  ProductionEditor,
  isEditorKind,
  type EditorKind,
} from "@/components/cabinet/ProductionStart";
import { ScenarioReaderButton } from "@/components/cabinet/ScenarioReaderButton";
import { LangProvider } from "@/lib/i18n";
import "@/styles.css";

const params = new URLSearchParams(location.search);
document.documentElement.dataset.theme = params.get("theme") === "light" ? "light" : "dark";
const lang = params.get("lang") === "en" ? "en" : "ru";

export function Studio() {
  const [kind, setKind] = useState<EditorKind | null>(null);
  return (
    <main className="mx-auto px-3 py-5 lg:px-6" style={{ maxWidth: 1050 }}>
      {params.has("script") ? (
        <ScenarioReaderButton script={"Кружка опять треснула?\nНе ставь глину на батарею."} />
      ) : kind ? (
        <ProductionEditor
          kind={kind}
          onBack={() => setKind(null)}
          onCreated={() => {}}
          onOpenChat={() => {}}
        />
      ) : (
        <ProductionStart
          readyItems={0}
          onPickKind={(next) => {
            if (isEditorKind(next)) setKind(next);
          }}
          onPickTab={() => {}}
        />
      )}
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <LangProvider initialLang={lang} initialSource="saved">
    <Studio />
  </LangProvider>,
);
