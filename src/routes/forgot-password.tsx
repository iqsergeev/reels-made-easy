import { createFileRoute, redirect } from "@tanstack/react-router";

/** Паролей больше нет: старые ссылки «Забыл пароль?» ведут на вход по коду. */
export const Route = createFileRoute("/forgot-password")({
  beforeLoad: () => {
    throw redirect({ to: "/login", replace: true });
  },
});
