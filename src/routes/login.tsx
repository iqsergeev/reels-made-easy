import { createFileRoute } from "@tanstack/react-router";
import { AuthForm } from "@/components/auth/AuthForm";

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [{ title: "Вход — Хитрые Reels" }, { name: "robots", content: "noindex" }],
  }),
  component: () => <AuthForm mode="signin" />,
});
