import { createFileRoute, redirect } from "@tanstack/react-router";

/** Паролей больше нет: старые ссылки из писем «Сброс пароля» ведут на вход по коду. */
export const Route = createFileRoute("/reset-password")({
  beforeLoad: () => {
    throw redirect({ to: "/login", replace: true });
  },
});
