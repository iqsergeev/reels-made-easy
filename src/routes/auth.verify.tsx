import { createFileRoute } from "@tanstack/react-router";
import { AuthForm } from "@/components/auth/AuthForm";
import { langFromHeadMatches, pageHead } from "@/lib/page-meta";

/**
 * Ссылка с кодом из письма «Твой код для входа»: /auth/verify?code=...&email=...
 * Это та же страница входа: код подставляется и проверяется сам, при ошибке остаётся обычная форма.
 * Реферер отключён, чтобы адрес с кодом не уходил на другие сайты.
 */
export const Route = createFileRoute("/auth/verify")({
  head: ({ matches }) => {
    const head = pageHead("login", langFromHeadMatches(matches), { noIndex: true, path: "/login" });
    return { ...head, meta: [...head.meta, { name: "referrer", content: "no-referrer" }] };
  },
  component: () => <AuthForm mode="signin" verifyLink />,
});
