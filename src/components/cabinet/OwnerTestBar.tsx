import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { FlaskConical } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { supabase } from "@/integrations/supabase/client";
import { getAuthUser } from "@/lib/auth-user";
import { isOwnerTestUser } from "@/lib/owner-test";
import { ownerResetCabinet, ownerSetTestSubscription } from "@/lib/owner-test.functions";
import { useT } from "@/lib/cabinet-i18n";
import type { Plan } from "@/lib/plan";

/**
 * Панель теста под шапкой кабинета — только для владельца. Показ решает почта
 * текущей сессии, но права проверяет сервер: остальным функции отвечают 403.
 */
export function OwnerTestBar({
  plan,
  onReset,
  onSubscription,
  onViewAsUser,
  variant = "bar",
}: {
  /** sidebar - столбиком внизу боковой панели кабинета (1.62). */
  variant?: "bar" | "sidebar";
  plan: Plan;
  /** «Смотреть как пользователь»: кабинет в браузере выглядит как у обычного пользователя. */
  onViewAsUser?: (() => void) | undefined;
  /** Кабинет сброшен — открыть его заново с онбординга. */
  onReset: () => void;
  /** Тестовая подписка изменена — обновить состояние кабинета. */
  onSubscription: () => void;
}) {
  const t = useT();
  const [owner, setOwner] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Окно подтверждения: обычное или предупреждение «идёт монтаж» с числом партий. */
  const [confirm, setConfirm] = useState<{ processing: number } | null>(null);
  const reset = useServerFn(ownerResetCabinet);
  const setSubscription = useServerFn(ownerSetTestSubscription);

  useEffect(() => {
    let alive = true;
    void getAuthUser(supabase).then(({ data }) => {
      if (alive) setOwner(isOwnerTestUser(data.user));
    });
    return () => {
      alive = false;
    };
  }, []);

  if (!owner) return null;

  const fail = (res: { forbidden?: boolean; error?: string }) =>
    setError(
      res.forbidden
        ? t.ownerTest.forbidden
        : res.error
          ? t.serverError(res.error)
          : t.ownerTest.failed,
    );

  async function runReset(force: boolean) {
    setBusy(true);
    setError(null);
    try {
      const res = await reset({ data: { force } });
      if (res.ok) {
        setConfirm(null);
        onReset();
      } else if ("processing" in res && res.processing) {
        setConfirm({ processing: res.processing });
      } else {
        setConfirm(null);
        fail(res);
      }
    } catch {
      setConfirm(null);
      setError(t.ownerTest.failed);
    } finally {
      setBusy(false);
    }
  }

  async function toggleSubscription() {
    setBusy(true);
    setError(null);
    try {
      const res = await setSubscription({ data: { active: plan !== "active" } });
      if (res.ok) onSubscription();
      else fail(res);
    } catch {
      setError(t.ownerTest.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="region"
      aria-label={t.ownerTest.label}
      className={
        variant === "sidebar"
          ? "flex flex-col gap-2 rounded-xl border border-dashed border-border bg-muted/40 p-2.5 text-[13px]"
          : "flex flex-wrap items-center gap-2 border-b border-dashed border-border bg-muted/40 px-6 py-2 text-[13px]"
      }
    >
      <span className="flex items-center gap-1.5 text-muted-foreground">
        <FlaskConical className="size-4" aria-hidden="true" /> {t.ownerTest.label}
      </span>
      <div className={variant === "sidebar" ? "flex flex-col gap-1.5 [&>button]:w-full [&>button]:justify-start" : "flex flex-wrap gap-2 sm:ml-auto"}>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => setConfirm({ processing: 0 })}
        >
          {t.ownerTest.reset}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => void toggleSubscription()}
        >
          {plan === "active" ? t.ownerTest.subOff : t.ownerTest.subOn}
        </Button>
        {onViewAsUser && (
          <Button size="sm" variant="outline" disabled={busy} onClick={onViewAsUser}>
            {t.ownerTest.viewAs}
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="w-full text-destructive">
          {error}
        </p>
      )}

      <AlertDialog
        open={confirm !== null}
        onOpenChange={(open) => !open && !busy && setConfirm(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm?.processing ? t.ownerTest.processingTitle : t.ownerTest.resetTitle}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm?.processing
                ? t.ownerTest.processingText(confirm.processing)
                : t.ownerTest.resetText}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{t.ownerTest.cancel}</AlertDialogCancel>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={() => void runReset(Boolean(confirm?.processing))}
            >
              {confirm?.processing ? t.ownerTest.forceConfirm : t.ownerTest.resetConfirm}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
