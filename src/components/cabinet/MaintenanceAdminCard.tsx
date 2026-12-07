import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { parseMaintenanceStatus, type MaintenanceStatus } from "@/lib/maintenance";

type RpcClient = {
  rpc: (
    fn: string,
    args?: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: { message?: string } | null }>;
};

const db = supabase as unknown as RpcClient;

/**
 * Админ-панель → «Тесты»: переключатель режима обслуживания (1.327).
 * Включён - все кроме админа видят «Сайт временно недоступен, скоро вернёмся».
 */
export function MaintenanceAdminCard() {
  const [status, setStatus] = useState<MaintenanceStatus | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: err } = await db.rpc("get_maintenance_status");
    if (err) {
      setError("Не удалось прочитать режим обслуживания.");
      return;
    }
    const next = parseMaintenanceStatus(data);
    setStatus(next);
    setMessage(next.message ?? "");
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async (enabled: boolean) => {
    setBusy(true);
    setError(null);
    const { data, error: err } = await db.rpc("set_maintenance", {
      p_enabled: enabled,
      p_message: message.trim() || null,
    });
    setBusy(false);
    if (err) {
      setError("Не удалось сохранить. Попробуй ещё раз.");
      return;
    }
    const next = parseMaintenanceStatus(data);
    setStatus(next);
    setMessage(next.message ?? "");
  };

  const on = status?.enabled === true;

  return (
    <section
      className="min-w-0 rounded-2xl border border-border bg-card p-4"
      data-testid="admin-maintenance"
    >
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">Режим обслуживания</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Когда включён, все кроме админа видят экран «Сайт временно недоступен, скоро вернёмся»
            вместо сайта и кабинета. Вход и админ-панель остаются доступны.
          </p>
        </div>
        <Switch
          checked={on}
          disabled={busy || status === null}
          onCheckedChange={(next) => void save(next)}
          aria-label="Режим обслуживания"
          data-testid="admin-maintenance-switch"
        />
      </div>
      <p className="mt-3 text-sm" data-testid="admin-maintenance-state">
        Сейчас: {status === null ? "проверяю…" : on ? "включён" : "выключен"}
      </p>
      <div className="mt-3 flex min-w-0 flex-col gap-2 sm:flex-row">
        <Input
          value={message}
          maxLength={280}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Свой текст под заголовком (необязательно)"
          aria-label="Свой текст на экране обслуживания"
          className="min-w-0"
        />
        <Button
          type="button"
          variant="outline"
          disabled={busy || status === null}
          onClick={() => void save(on)}
        >
          Сохранить текст
        </Button>
      </div>
      {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
    </section>
  );
}
