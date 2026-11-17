import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, LoaderCircle, MailWarning } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/cabinet-i18n";
import { currentEmail } from "@/lib/auth";
import {
  confirmEmailVerification,
  getEmailStatus,
  requestEmailVerification,
} from "@/lib/email-verification.functions";

type Status = "loading" | "verified" | "unverified" | "unavailable";
type Notice = { kind: "ok" | "error"; text: string } | null;

/**
 * Статус почты в «Аккаунте»: «Подтверждена» или «Не подтверждена» + «Подтвердить».
 * Своё подтверждение поверх автоподтверждения Supabase (миграция 0024). До миграции блока нет.
 */
export function EmailVerification({ verifyToken = null }: { verifyToken?: string | null }) {
  const t = useT();
  const loadStatus = useServerFn(getEmailStatus);
  const request = useServerFn(requestEmailVerification);
  const confirm = useServerFn(confirmEmailVerification);
  const [status, setStatus] = useState<Status>("loading");
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  const usedToken = useRef<string | null>(null);

  useEffect(() => {
    let alive = true;
    const run = async () => {
      if (verifyToken && usedToken.current !== verifyToken) {
        usedToken.current = verifyToken;
        const res = await confirm({ data: { token: verifyToken } }).catch(() => ({ status: "unavailable" as const }));
        if (!alive) return;
        if (res.status === "verified") {
          setStatus("verified");
          setNotice({ kind: "ok", text: t.settings.emailConfirmDone });
          return;
        }
        if (res.status === "invalid") setNotice({ kind: "error", text: t.settings.emailConfirmInvalid });
      }
      const st = await loadStatus().catch(() => ({ status: "unavailable" as const }));
      if (alive) setStatus(st.status);
    };
    void run();
    return () => {
      alive = false;
    };
  }, [verifyToken, confirm, loadStatus, t]);

  const send = async () => {
    setNotice(null);
    setBusy(true);
    const res = await request({ data: { origin: window.location.origin } }).catch(() => ({ ok: false, error: "send_failed" }));
    setBusy(false);
    if (res.ok) {
      setNotice({ kind: "ok", text: t.settings.emailConfirmSent(await currentEmail().catch(() => null)) });
      return;
    }
    const text =
      res.error === "too_soon"
        ? t.settings.emailConfirmTooSoon
        : res.error === "too_many" || res.error === "rate_limit"
          ? t.settings.emailConfirmTooMany
          : t.settings.emailConfirmFailed;
    setNotice({ kind: "error", text });
  };

  if (status === "loading" || status === "unavailable") return null;

  return (
    <div className="mt-3">
      <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        {t.settings.emailStatusLabel}
        {status === "verified" ? (
          <span className="inline-flex min-h-7 items-center gap-1 rounded-full bg-peach px-2.5 text-[12px] font-bold text-peach-foreground">
            <CheckCircle2 className="size-3.5" aria-hidden="true" />
            {t.settings.emailVerified}
          </span>
        ) : (
          <span className="inline-flex min-h-7 items-center gap-1 rounded-full border border-border px-2.5 text-[12px] font-bold text-foreground">
            <MailWarning className="size-3.5" aria-hidden="true" />
            {t.settings.emailUnverified}
          </span>
        )}
      </p>
      {status === "unverified" && (
        <Button type="button" size="lg" className="mt-3 h-12 w-full sm:w-auto" disabled={busy} onClick={() => void send()}>
          {busy && <LoaderCircle className="animate-spin" aria-hidden="true" />}
          {t.settings.emailConfirm}
        </Button>
      )}
      {notice && (
        <p role={notice.kind === "error" ? "alert" : "status"} className={`mt-3 text-sm ${notice.kind === "error" ? "text-destructive" : "text-brand"}`}>
          {notice.text}
        </p>
      )}
    </div>
  );
}
