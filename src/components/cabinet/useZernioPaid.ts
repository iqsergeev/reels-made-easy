import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { getZernioPaid } from "@/lib/zernio-key.functions";

/**
 * Платный ли аккаунт Zernio пользователя (есть сохранённая карта). Пока не узнали или ошибка - false,
 * поэтому счётчик лимита аккаунтов показывается только при надёжно платном аккаунте.
 */
export function useZernioPaid(enabled: boolean, keyMask: string | null): boolean {
  const read = useServerFn(getZernioPaid);
  const [paid, setPaid] = useState(false);
  useEffect(() => {
    setPaid(false);
    if (!enabled) return;
    let off = false;
    void read()
      .then((r) => {
        if (!off) setPaid(r.paid === true);
      })
      .catch(() => undefined);
    return () => {
      off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, keyMask]);
  return paid;
}
