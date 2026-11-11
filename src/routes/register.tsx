import { createFileRoute } from "@tanstack/react-router";
import { AuthForm } from "@/components/auth/AuthForm";

export const Route = createFileRoute("/register")({
  head: () => ({
    meta: [
      { title: "Регистрация — Хитрые Reels" },
      {
        name: "description",
        content: "Создай аккаунт «Хитрые Reels» — первая партия Reels бесплатно.",
      },
    ],
  }),
  component: () => <AuthForm mode="signup" />,
});
