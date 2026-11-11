import { createFileRoute } from "@tanstack/react-router";
import { AuthForm } from "@/components/auth/AuthForm";

export const Route = createFileRoute("/register")({
  head: () => ({
    meta: [
      { title: "Регистрация — Хитрые Reels" },
      { property: "og:title", content: "Регистрация — Хитрые Reels" },
      {
        property: "og:description",
        content: "Создай аккаунт «Хитрые Reels» — первая партия Reels бесплатно.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      {
        name: "description",
        content: "Создай аккаунт «Хитрые Reels» — первая партия Reels бесплатно.",
      },
    ],
  }),
  component: () => <AuthForm mode="signup" />,
});
