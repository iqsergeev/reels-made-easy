import { useEffect, useState } from "react";
import { CONSULT_TOPICS, type ConsultTopicId } from "@/lib/presentation-consult";

/**
 * Вкладки с вопросами к часовой консультации.
 * Стрелки и пробел по-прежнему листают слайды: внутри блока переключаются только сами вкладки.
 */
export function PresentationConsult({ active }: { active: boolean }) {
  const [tab, setTab] = useState<ConsultTopicId>(CONSULT_TOPICS[0]!.id);
  const topic = CONSULT_TOPICS.find((item) => item.id === tab) ?? CONSULT_TOPICS[0]!;

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const i = CONSULT_TOPICS.findIndex((item) => item.id === tab);
      if (e.key === "[" || (e.key === "PageUp" && e.shiftKey)) {
        e.preventDefault();
        const next = CONSULT_TOPICS[(i - 1 + CONSULT_TOPICS.length) % CONSULT_TOPICS.length]!;
        setTab(next.id);
      } else if (e.key === "]" || (e.key === "PageDown" && e.shiftKey)) {
        e.preventDefault();
        const next = CONSULT_TOPICS[(i + 1) % CONSULT_TOPICS.length]!;
        setTab(next.id);
      } else if (/^[1-5]$/.test(e.key)) {
        const next = CONSULT_TOPICS[Number(e.key) - 1];
        if (next) {
          e.preventDefault();
          setTab(next.id);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, tab]);

  return (
    <div className="xp-consult" data-testid="consult-panel">
      <div className="xp-consult-tabs" role="tablist" aria-label="Темы вопросов">
        {CONSULT_TOPICS.map((item) => {
          const selected = item.id === topic.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              id={`consult-tab-${item.id}`}
              aria-selected={selected}
              aria-controls={`consult-panel-${item.id}`}
              aria-label={item.label}
              title={item.label}
              tabIndex={selected ? 0 : -1}
              className="xp-consult-tab"
              data-testid={`consult-tab-${item.id}`}
              onClick={() => setTab(item.id)}
            >
              {item.tab}
            </button>
          );
        })}
      </div>
      <h3 className="xp-consult-topic">{topic.label}</h3>
      <ol
        className="xp-consult-list"
        role="tabpanel"
        id={`consult-panel-${topic.id}`}
        aria-labelledby={`consult-tab-${topic.id}`}
        data-testid="consult-list"
      >
        {topic.questions.map((question, i) => (
          <li key={question} className="xp-consult-item">
            <span className="xp-consult-num" aria-hidden="true">
              {String(i + 1).padStart(2, "0")}
            </span>
            <span>{question}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
