import { createFileRoute } from "@tanstack/react-router";
import { AuthForm } from "@/components/auth/AuthForm";
import { langFromHeadMatches, pageHead } from "@/lib/page-meta";

export const Route = createFileRoute("/register")({
  head: ({ matches }) => pageHead("register", langFromHeadMatches(matches), { noIndex: true }),
  component: () => <AuthForm mode="signup" />,
});
