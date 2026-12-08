import { useMemo, useState, type ReactNode } from "react";
import { Check, ChevronDown, Search, Sparkles } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import {
  AI_MODELS,
  AI_PROVIDER_NAMES,
  AI_PROVIDER_ORDER,
  SMART_MODEL_ID,
  findAiModel,
  type AiProvider,
  type PriceTier,
} from "@/lib/ai-models";
import { ChatGptIcon, ClaudeIcon, GrokIcon } from "./mcp-client-icons";

function ProviderIcon({
  provider,
  className,
}: {
  provider: AiProvider | "smart";
  className?: string;
}) {
  if (provider === "grok") return <GrokIcon className={className} fill="currentColor" />;
  if (provider === "anthropic") return <ClaudeIcon className={className} fill="currentColor" />;
  if (provider === "openai") return <ChatGptIcon className={className} />;
  return <Sparkles className={className} aria-hidden="true" />;
}

const PRICE_CLASS: Record<PriceTier, string> = {
  cheap: "bg-foreground/[0.06] text-muted-foreground",
  medium: "bg-foreground/10 text-foreground/80",
  expensive: "bg-foreground/[0.16] text-foreground",
  very_expensive: "bg-foreground text-background",
};

export function ChatModelPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (id: string) => void;
}) {
  const t = useT();
  const M = t.assistantChat.modelPicker;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const picked = findAiModel(value);
  const label = picked ? picked.name : M.smart;

  const q = query.trim().toLowerCase();
  const groups = useMemo(
    () =>
      AI_PROVIDER_ORDER.map((p) => ({
        provider: p,
        items: AI_MODELS.filter(
          (m) =>
            m.provider === p &&
            (!q ||
              m.name.toLowerCase().includes(q) ||
              AI_PROVIDER_NAMES[p].toLowerCase().includes(q)),
        ),
      })).filter((g) => g.items.length > 0),
    [q],
  );
  const smartVisible = !q || M.smart.toLowerCase().includes(q) || "smart".includes(q);

  const choose = (id: string) => {
    onChange(id);
    setOpen(false);
    setQuery("");
  };

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setQuery("");
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          data-testid="chat-mode-trigger"
          aria-label={`${M.label}: ${label}`}
          className="chat-mode-btn inline-flex h-11 min-w-0 max-w-[46vw] shrink cursor-pointer items-center gap-1 rounded-full px-3 transition-colors sm:max-w-[260px]"
        >
          <Sparkles className="size-5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 truncate text-[14px] font-medium" data-testid="chat-model-label">
            {label}
          </span>
          <ChevronDown className="size-4 shrink-0 opacity-70" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        side="bottom"
        sideOffset={8}
        collisionPadding={12}
        data-testid="chat-model-menu"
        className="chat-menu flex w-[min(340px,calc(100vw-24px))] max-h-[min(520px,var(--radix-popover-content-available-height))] flex-col overflow-hidden rounded-2xl p-0"
      >
        <div className="shrink-0 p-2 pb-1">
          <label className="flex h-10 items-center gap-2 rounded-xl bg-foreground/[0.06] px-3">
            <Search className="size-4 shrink-0 opacity-60" aria-hidden="true" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={M.search}
              aria-label={M.search}
              data-testid="chat-model-search"
              autoComplete="off"
              className="min-w-0 flex-1 bg-transparent text-[16px] text-foreground outline-none placeholder:text-muted-foreground sm:text-[14px]"
            />
          </label>
        </div>
        <div
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2"
          data-testid="chat-model-list"
        >
          {smartVisible && (
            <>
              <SectionTitle>{M.recommended}</SectionTitle>
              <ModelRow
                testId="chat-model-smart"
                icon={<Sparkles className="size-5" aria-hidden="true" />}
                name={M.smart}
                badge={
                  <span className="rounded-md border border-foreground/30 px-1.5 py-px text-[10px] font-semibold tracking-wide">
                    {M.new}
                  </span>
                }
                sub={M.smartHint}
                selected={value === SMART_MODEL_ID}
                onSelect={() => choose(SMART_MODEL_ID)}
              />
            </>
          )}
          {groups.length > 0 && <SectionTitle>{M.all}</SectionTitle>}
          {groups.map((g) => (
            <div key={g.provider} data-testid={`chat-model-group-${g.provider}`}>
              {g.items.map((m) => {
                const live = Boolean(m.gateway);
                return (
                  <ModelRow
                    key={m.id}
                    testId={`chat-model-${m.id}`}
                    icon={<ProviderIcon provider={m.provider} className="size-5" />}
                    name={m.name}
                    badge={
                      <>
                        <span
                          className={cn(
                            "rounded-md px-1.5 py-px text-[11px] font-medium",
                            PRICE_CLASS[m.price],
                          )}
                        >
                          {M.price[m.price]}
                        </span>
                        {!live && (
                          <span className="rounded-md border border-dashed border-foreground/30 px-1.5 py-px text-[11px] font-medium text-muted-foreground">
                            {M.soon}
                          </span>
                        )}
                      </>
                    }
                    sub={M.plan[m.plan]}
                    selected={value === m.id}
                    disabled={!live}
                    onSelect={() => live && choose(m.id)}
                  />
                );
              })}
            </div>
          ))}
          {!smartVisible && groups.length === 0 && (
            <p className="px-3 py-6 text-center text-[14px] text-muted-foreground">{M.empty}</p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <div className="px-3 pb-1 pt-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
      {children}
    </div>
  );
}

function ModelRow(p: {
  testId: string;
  icon: ReactNode;
  name: string;
  badge?: ReactNode;
  sub: string;
  selected: boolean;
  disabled?: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      data-testid={p.testId}
      disabled={p.disabled}
      aria-pressed={p.selected}
      onClick={p.onSelect}
      className={cn(
        "chat-menu-item flex w-full min-h-12 items-center gap-3 rounded-xl px-3 py-1.5 text-left transition-colors",
        p.disabled ? "cursor-not-allowed opacity-55" : "cursor-pointer",
      )}
    >
      <span className="flex size-6 shrink-0 items-center justify-center">{p.icon}</span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span className="truncate text-[15px] font-semibold">{p.name}</span>
          {p.badge}
        </span>
        <span className="truncate text-[13px] text-muted-foreground">{p.sub}</span>
      </span>
      {p.selected && <Check className="size-4 shrink-0" aria-hidden="true" />}
    </button>
  );
}
