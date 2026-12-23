import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useT } from "@/lib/cabinet-i18n";
import { confirmEmailVerification } from "@/lib/email-verification.functions";

type Notice = { kind: "ok" | "error"; text: string } | null;

/**
 * Почта для входа: статус «Не подтверждена» и кнопку «Подтвердить» убрали (вход по почте уже подтверждает её).
 * Остаётся только тихое подтверждение по старой ссылке из письма (?verify=...), чтобы она не ломалась.
 */
export function EmailVerification({ verifyToken = null }: { verifyToken?: string | null }) {
  const t = useT();
  const confirm = useServerFn(confirmEmailVerification);
  const [notice, setNotice] = useState<Notice>(null);
  const usedToken = useRef<string | null>(null);

  useEffect(() => {
    if (!verifyToken || usedToken.current === verifyToken) return;
    usedToken.current = verifyToken;
    let alive = true;
    void confirm({ data: { token: verifyToken } })
      .catch(() => ({ status: "unavailable" as const }))
      .then((res) => {
        if (!alive) return;
        if (res.status === "verified") setNotice({ kind: "ok", text: t.settings.emailConfirmDone });
        else if (res.status === "invalid") setNotice({ kind: "error", text: t.settings.emailConfirmInvalid });
      });
    return () => {
      alive = false;
    };
  }, [verifyToken, confirm, t]);

  if (!notice) return null;
  return (
    <p role={notice.kind === "error" ? "alert" : "status"} className={`mt-3 text-sm ${notice.kind === "error" ? "text-destructive" : "text-brand"}`}>
      {notice.text}
    </p>
  );
}
