import * as React from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type PasswordInputProps = Omit<React.ComponentProps<"input">, "type"> & {
  /** aria-label кнопки, пока пароль скрыт. */
  showLabel?: string;
  /** aria-label кнопки, пока пароль виден. */
  hideLabel?: string;
};

/** Поле пароля с кнопкой-глазом внутри: «Показать пароль» / «Скрыть пароль». */
const PasswordInput = React.forwardRef<HTMLInputElement, PasswordInputProps>(
  ({ className, showLabel = "Показать пароль", hideLabel = "Скрыть пароль", disabled, ...props }, ref) => {
    const [visible, setVisible] = React.useState(false);
    const label = visible ? hideLabel : showLabel;
    return (
      <span className="relative block w-full">
        <Input
          ref={ref}
          type={visible ? "text" : "password"}
          disabled={disabled}
          className={cn("pr-11", className)}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          {...props}
        />
        <button
          type="button"
          aria-label={label}
          title={label}
          aria-pressed={visible}
          disabled={disabled}
          onClick={(e) => {
            e.preventDefault();
            setVisible((v) => !v);
          }}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
        >
          {visible ? <EyeOff className="size-[18px]" aria-hidden="true" /> : <Eye className="size-[18px]" aria-hidden="true" />}
        </button>
      </span>
    );
  },
);
PasswordInput.displayName = "PasswordInput";

export { PasswordInput };
