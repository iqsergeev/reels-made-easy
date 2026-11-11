import { createFileRoute } from "@tanstack/react-router";
import { AuthForm } from "@/components/auth/AuthForm";

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [
      { title: "Вход — Хитрые Reels" },
      { name: "description", content: "Войди в личный кабинет «Хитрые Reels»." },
      { property: "og:title", content: "Вход — Хитрые Reels" },
      { property: "og:description", content: "Войди в личный кабинет «Хитрые Reels»." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => <AuthForm mode="signin" />,
});
