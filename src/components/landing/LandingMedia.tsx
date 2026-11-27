import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type LandingMediaProps = {
  /** CSS aspect-ratio, например «9/16» или «886/1920». */
  ratio: string;
  className?: string;
  children: ReactNode;
};

/**
 * Слот под фото или видео на лендинге: место в вёрстке занято сразу,
 * даже пока файл ещё грузится. Иначе Safari рисует медиа с нулевой
 * высоты и сдвигает текст вниз (CLS).
 */
export function LandingMedia({ ratio, className, children }: LandingMediaProps) {
  return (
    <div className={cn("relative overflow-hidden bg-muted", className)} style={{ aspectRatio: ratio }}>
      <div className="absolute inset-0 [&>img]:h-full [&>img]:w-full [&>img]:object-cover [&>video]:h-full [&>video]:w-full [&>video]:object-cover">
        {children}
      </div>
    </div>
  );
}
