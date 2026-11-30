import { useState } from "react";
import { X } from "lucide-react";
import { addKeywords, KEYWORDS_MAX } from "@/lib/keyword-bots";
import { useT } from "@/lib/cabinet-i18n";

/** Поле с тегами: слово добавляется по Enter или запятой (и при уходе с поля). */
export function KeywordTagInput({
  value,
  onChange,
  id,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  id?: string;
}) {
  const t = useT().keywordBots;
  const [text, setText] = useState("");
  const commit = (raw: string) => {
    if (!raw.trim()) return;
    onChange(addKeywords(value, raw));
    setText("");
  };
  return (
    <div
      className="flex min-w-0 flex-wrap items-center gap-1.5 rounded-xl border border-input bg-background p-2"
      data-testid="keyword-tag-input"
    >
      {value.map((w) => (
        <span
          key={w}
          className="inline-flex max-w-full items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-sm font-semibold"
        >
          <span className="truncate">{w}</span>
          <button
            type="button"
            className="grid h-5 w-5 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-background"
            aria-label={t.removeWord(w)}
            onClick={() => onChange(value.filter((x) => x !== w))}
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </span>
      ))}
      {value.length < KEYWORDS_MAX && (
        <input
          id={id}
          value={text}
          enterKeyHint="done"
          autoCapitalize="characters"
          className="min-w-[8rem] flex-1 bg-transparent px-1 py-1 text-base outline-none placeholder:text-muted-foreground"
          placeholder={value.length ? "" : t.keywordsPlaceholder}
          aria-label={t.keywords}
          onChange={(e) => {
            const v = e.target.value;
            if (/[,;]/.test(v)) commit(v);
            else setText(v);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commit(text);
            } else if (e.key === "Backspace" && !text && value.length) {
              onChange(value.slice(0, -1));
            }
          }}
          onBlur={() => commit(text)}
        />
      )}
    </div>
  );
}
