import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { copyTextToClipboard, okiCopyText } from "@/lib/oki-copy";

/** Тихая монохромная кнопка «Скопировать текст» под ответом OKI. */
export function OkiCopyButton({ text, lang = "ru" }: { text: string; lang?: "ru" | "en" }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const clean = okiCopyText(text);
  if (!clean) return null;
  const label = lang === "en" ? "Copy text" : "Скопировать текст";
  const done = lang === "en" ? "Copied" : "Скопировано";
  return (
    <button
      type="button"
      data-testid="oki-copy-reply"
      aria-label={copied ? done : label}
      title={label}
      onClick={async () => {
        const ok = await copyTextToClipboard(clean);
        if (!ok) return;
        setCopied(true);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(false), 2000);
      }}
      className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full px-2 text-[12px] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
      {copied ? <span>{done}</span> : null}
    </button>
  );
}
