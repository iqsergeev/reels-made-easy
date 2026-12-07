import { useEffect } from "react";
import { releaseBoot } from "@/lib/boot-loader";
import { MAINTENANCE_TEXT, MAINTENANCE_TITLE } from "@/lib/maintenance";

/**
 * Экран режима обслуживания (1.327). Вид один в один со статической public/offline.html.
 * Цвета - токены темы сайта, поэтому ручной выбор темы тоже учитывается.
 */
export function MaintenanceScreen({ message }: { message?: string | null }) {
  useEffect(() => {
    releaseBoot();
  }, []);
  return (
    <div
      data-testid="maintenance-screen"
      className="flex min-h-[100dvh] w-full max-w-full items-center justify-center overflow-x-hidden bg-background px-5 py-6 text-center text-foreground"
    >
      <main className="w-full max-w-[34rem]">
        <div className="font-display text-[1.75rem] font-bold leading-tight tracking-tight">
          xReels.
        </div>
        <h1 className="mt-7 text-balance text-[1.375rem] font-semibold leading-snug tracking-tight">
          {MAINTENANCE_TITLE}
        </h1>
        <p className="mt-3 text-balance text-[0.9375rem] leading-normal text-muted-foreground">
          {message?.trim() || MAINTENANCE_TEXT}
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-7 inline-flex min-h-11 cursor-pointer items-center justify-center rounded-xl bg-primary px-6 py-2.5 text-[0.9375rem] font-semibold text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          Обновить
        </button>
      </main>
    </div>
  );
}
