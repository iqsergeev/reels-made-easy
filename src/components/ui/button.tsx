import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 disabled:cursor-not-allowed [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground shadow hover:bg-primary/90",
        destructive: "bg-destructive text-destructive-foreground shadow-sm hover:bg-destructive/90",
        outline:
          "border border-input bg-background shadow-sm hover:bg-accent hover:text-accent-foreground",
        secondary: "bg-secondary text-secondary-foreground shadow-sm hover:bg-secondary/80",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        link: "text-primary underline-offset-4 hover:underline",
        hero: "bg-peach-gradient text-peach-foreground font-display font-semibold uppercase tracking-normal shadow-soft hover:brightness-105 hover:-translate-y-0.5 transition-all",
      },
      size: {
        default: "h-9 px-4 py-2",
        sm: "h-8 rounded-md px-3 text-xs",
        lg: "h-10 rounded-md px-8",
        xl: "h-14 rounded-lg px-8 text-sm",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />
    );
  },
);
Button.displayName = "Button";

/**
 * Широкие CTA кабинета на узком экране: кнопка занимает всю ширину,
 * текст переносится, высота растёт, шрифт и отступы чуть меньше.
 * С md и выше внешний вид как у обычной size xl / lg. Лендинг этот класс не использует.
 */
export const cabinetCtaClass =
  "h-auto min-h-14 w-full min-w-0 max-w-full px-3 py-2 text-center text-[13px] leading-tight tracking-tight whitespace-normal sm:px-8 sm:text-sm md:h-14 md:py-0 md:text-sm md:tracking-normal md:whitespace-nowrap";

export const cabinetCtaLgClass =
  "h-auto min-h-10 w-full min-w-0 max-w-full px-3 py-2 text-center text-[13px] leading-tight tracking-tight whitespace-normal sm:px-4 sm:text-sm md:h-10 md:px-8 md:py-0 md:text-sm md:tracking-normal md:whitespace-nowrap";

/**
 * Компактная круглая кнопка с цветами главной CTA кабинета (как «Оформить подписку»):
 * лайм и тёмный текст в светлой и тёмной теме, включая hover / active / focus.
 * Не использовать bg-brand: в светлой теме brand - тёмно-оливковый акцентный текст.
 */
export const cabinetPrimaryPillClass =
  "inline-flex h-8 shrink-0 cursor-pointer items-center rounded-full bg-peach px-2.5 text-[12px] font-semibold text-peach-foreground transition-[filter] hover:brightness-105 active:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export { Button, buttonVariants };

/**
 * Липкая панель с главной кнопкой раздела (собрать ролики) внизу экрана: на телефоне
 * над нижней панелью вкладок, на компьютере у нижнего края. --cta-stack - высота
 * плашки «Оформить подписку», если она тоже прилипла снизу (ставит кабинет).
 */
export const cabinetStickyBarClass =
  "sticky z-30 -mx-2 mt-8 rounded-xl border border-border bg-background/95 p-2 shadow-card backdrop-blur bottom-[calc(68px+var(--cta-stack,0px)+env(safe-area-inset-bottom))] lg:bottom-[calc(1rem+var(--cta-stack,0px))]";

/** Та же липкая панель без нижних вкладок (воронка нового пользователя): у самого низа экрана. */
export const funnelStickyBarClass =
  "sticky z-30 -mx-2 mt-8 rounded-xl border border-border bg-background/95 p-2 shadow-card backdrop-blur bottom-[calc(0.5rem+env(safe-area-inset-bottom))] lg:bottom-4";
