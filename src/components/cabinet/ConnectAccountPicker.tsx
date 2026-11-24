import { LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/cabinet-i18n";
import type { ConnectChoice, ConnectPlatform } from "@/lib/instagram-connect";

export type ConnectAccountPickerProps = {
  platform: ConnectPlatform;
  pages: ConnectChoice[];
  loading?: boolean;
  error?: string | null;
  submittingId?: string | null;
  onSelect: (pageId: string) => void;
  onCancel: () => void;
};

function pageLabel(page: ConnectChoice, platform: ConnectPlatform): string {
  if (platform === "instagram") {
    const handle = page.instagramUsername || page.username;
    const name = page.name;
    if (handle && name && name !== handle) return `${name} · @${handle.replace(/^@/, "")}`;
    if (handle) return `@${handle.replace(/^@/, "")}`;
    return name;
  }
  if (page.username && page.name && page.username !== page.name) return `${page.name} · ${page.username}`;
  return page.name || page.username;
}

/**
 * Выбор страницы Facebook или аккаунта Instagram после входа в сеть.
 * Стили как у блока «Соцсети» в кабинете, без бренда стороннего сервиса.
 */
export function ConnectAccountPicker({
  platform,
  pages,
  loading = false,
  error = null,
  submittingId = null,
  onSelect,
  onCancel,
}: ConnectAccountPickerProps) {
  const t = useT();
  const title = platform === "facebook" ? t.socials.pickFacebookTitle : t.socials.pickInstagramTitle;
  const hint = platform === "facebook" ? t.socials.pickFacebookHint : t.socials.pickInstagramHint;
  const busy = Boolean(submittingId) || loading;

  return (
    <section aria-label={title} className="mb-6 max-w-[720px]" data-testid="connect-account-picker">
      <h3 className="text-[17px] font-semibold">{title}</h3>
      <p className="mt-1 text-[13px] leading-snug text-muted-foreground">{hint}</p>
      <div className="mt-3 overflow-hidden rounded-lg border border-border bg-card">
        {loading ? (
          <div className="flex items-center gap-2 px-4 py-6 text-sm text-muted-foreground" role="status">
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            {t.socials.pickLoading}
          </div>
        ) : pages.length === 0 ? (
          <p className="px-4 py-5 text-sm text-muted-foreground">{t.socials.pickEmpty}</p>
        ) : (
          pages.map((page, index) => {
            const submitting = submittingId === page.id;
            return (
              <div
                key={page.id}
                className={`flex flex-nowrap items-center gap-2 px-3 py-2.5 sm:px-4 ${index > 0 ? "border-t border-border" : ""}`}
              >
                <span className="min-w-0 flex-1 truncate text-[13px] font-semibold sm:text-[14px]">
                  {pageLabel(page, platform)}
                </span>
                <Button
                  type="button"
                  variant="hero"
                  size="sm"
                  className="h-7 shrink-0 px-2 text-[11px]"
                  disabled={busy}
                  onClick={() => onSelect(page.id)}
                >
                  {submitting && <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />}
                  {t.socials.pickSubmit}
                </Button>
              </div>
            );
          })
        )}
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <Button type="button" variant="ghost" size="sm" className="mt-3 h-8 px-2" disabled={busy} onClick={onCancel}>
        {t.socials.pickCancel}
      </Button>
    </section>
  );
}
