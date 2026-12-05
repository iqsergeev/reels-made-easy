import { createFileRoute } from "@tanstack/react-router";
import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";
import { langFromHeadMatches, pageHead } from "@/lib/page-meta";

/** Ссылка из письма «Сброс пароля» ведёт сюда; токены в #хэше - только в браузере. */
export const Route = createFileRoute("/reset-password")({
  ssr: false,
  head: ({ matches }) => pageHead("reset-password", langFromHeadMatches(matches), { noIndex: true }),
  component: ResetPasswordForm,
});
