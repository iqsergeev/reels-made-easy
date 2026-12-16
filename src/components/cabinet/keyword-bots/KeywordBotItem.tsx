import { useState } from "react";
import {
  BarChart3,
  Copy,
  Facebook,
  Instagram,
  Link2,
  MoreHorizontal,
  Pencil,
  Settings2,
  Trash2,
  Users,
} from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import { useT } from "@/lib/cabinet-i18n";
import { botTitleWord, type KeywordBot, syncErrorText } from "@/lib/keyword-bots";

export type KeywordBotAction =
  "edit" | "analytics" | "contacts" | "link" | "duplicate" | "settings";

export function KeywordBotItem({
  bot,
  busy,
  onToggle,
  onAction,
  onDelete,
  onRetrySync,
}: {
  bot: KeywordBot;
  busy?: boolean;
  onToggle: (active: boolean) => void;
  onAction: (action: KeywordBotAction) => void;
  onDelete: () => void;
  onRetrySync: () => void;
}) {
  const t = useT().keywordBots;
  const [confirm, setConfirm] = useState(false);
  const word = botTitleWord(bot);
  const title = bot.trigger === "dm" ? t.titleDm(word) : t.titleComment(word);
  const handle = bot.platform === "instagram" ? `@${bot.accountUsername}` : bot.accountUsername;
  const s = bot.summary;
  const Icon = bot.platform === "facebook" ? Facebook : Instagram;

  return (
    <article
      className="min-w-0 rounded-2xl border border-border bg-card p-4"
      data-testid="keyword-bot-item"
      aria-label={title}
    >
      <div className="flex min-w-0 items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-muted text-foreground">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm text-muted-foreground">{handle}</div>
          <div className="mt-0.5 break-words text-base font-semibold">
            {bot.name ? `${title} · ${bot.name}` : title}
          </div>
          <span
            className={
              bot.isActive
                ? "mt-1.5 inline-flex items-center gap-1.5 rounded-full border border-emerald-500/50 bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-400"
                : "mt-1.5 inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/50 px-2 py-0.5 text-xs font-medium text-muted-foreground"
            }
            data-testid="keyword-bot-status"
          >
            <span
              className={
                bot.isActive
                  ? "h-1.5 w-1.5 rounded-full bg-emerald-500"
                  : "h-1.5 w-1.5 rounded-full bg-muted-foreground"
              }
            />
            {bot.isActive ? t.statusOn : t.statusOff}
          </span>
        </div>
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            aria-label={t.menu}
            disabled={busy}
            data-testid="keyword-bot-menu"
          >
            <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60 max-w-[calc(100vw-1.5rem)]">
            <DropdownMenuItem
              onSelect={(e) => {
                e.preventDefault();
                onToggle(!bot.isActive);
              }}
              className="justify-between"
            >
              {bot.isActive ? t.menuToggleOff : t.menuToggleOn}
              <Switch
                checked={bot.isActive}
                tabIndex={-1}
                aria-hidden="true"
                className="pointer-events-none data-[state=checked]:bg-emerald-500"
              />
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => onAction("edit")}>
              <Pencil aria-hidden="true" />
              {t.menuEdit}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onAction("analytics")}>
              <BarChart3 aria-hidden="true" />
              {t.menuAnalytics}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onAction("contacts")}>
              <Users aria-hidden="true" />
              {t.menuContacts}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onAction("link")}>
              <Link2 aria-hidden="true" />
              {t.menuLink}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => onAction("duplicate")}>
              <Copy aria-hidden="true" />
              {t.menuDuplicate}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onAction("settings")}>
              <Settings2 aria-hidden="true" />
              {t.menuSettings}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={() => setConfirm(true)}
              className="text-destructive focus:text-destructive"
              data-testid="keyword-bot-delete"
            >
              <Trash2 aria-hidden="true" />
              {t.menuDelete}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
        {[
          { label: t.contacts, value: s ? String(s.contacts) : "-" },
          { label: t.conversion, value: s ? `${s.conversion}%` : "-" },
          { label: t.runs, value: s ? String(s.runs) : "-" },
        ].map((c) => (
          <div key={c.label} className="min-w-0 rounded-xl bg-muted/50 px-1 py-2">
            <dt className="truncate text-[11px] text-muted-foreground">{c.label}</dt>
            <dd className="text-lg font-semibold tabular-nums">{c.value}</dd>
          </div>
        ))}
      </dl>

      {bot.syncError && (
        <div className="mt-3">
          <p className="break-words text-xs text-muted-foreground" role="status">
            {syncErrorText(t, bot.syncError, t.syncError)}
          </p>
          {bot.isActive && !bot.synced && (
            <button type="button" className="mt-1 min-h-11 text-sm font-medium underline disabled:opacity-50"
              disabled={busy} onClick={onRetrySync}>
              {t.retrySync}
            </button>
          )}
        </div>
      )}

      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.deleteTitle}</AlertDialogTitle>
            <AlertDialogDescription>{t.deleteText}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.cancel}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={onDelete}
              data-testid="keyword-bot-delete-confirm"
            >
              {t.deleteConfirm}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </article>
  );
}
