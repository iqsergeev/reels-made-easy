import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Единый заголовок раздела кабинета (по образцу «Медиаплана»): крупный заголовок, серый подзаголовок, слот справа на линии заголовка. */
export function PageHeader({
  title,
  lead,
  right,
  id,
  children,
  className,
  testId,
}: {
  title: ReactNode;
  lead?: ReactNode;
  right?: ReactNode;
  id?: string;
  children?: ReactNode;
  className?: string;
  testId?: string;
}) {
  return (
    <div className={cn("w-full min-w-0", className)} data-testid={testId ?? "page-header"}>
      <div className="flex min-w-0 items-center justify-between gap-3">
        <h1 id={id} className="min-w-0 break-words text-[32px] leading-tight max-lg:text-[24px]">
          {title}
        </h1>
        {right ? <div className="flex min-w-0 shrink items-center justify-end gap-2" data-testid="page-header-right">{right}</div> : null}
      </div>
      {lead ? <p className="mt-1 text-[14px] leading-snug text-muted-foreground">{lead}</p> : null}
      {children}
    </div>
  );
}
