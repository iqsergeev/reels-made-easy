import { createFileRoute } from "@tanstack/react-router";
import { ForgotPasswordForm } from "@/components/auth/ForgotPasswordForm";
import { langFromHeadMatches, pageHead } from "@/lib/page-meta";

export const Route = createFileRoute("/forgot-password")({
  head: ({ matches }) => pageHead("login", langFromHeadMatches(matches), { noIndex: true }),
  component: ForgotPasswordForm,
});
