import { createFileRoute } from "@tanstack/react-router";
import { AgentsPage } from "@/components/guides/InfoPage";
import { infoHead } from "@/lib/info-meta";

export const Route = createFileRoute("/en/ai")({
  head: () => infoHead("ai", "en"),
  component: () => <AgentsPage lang="en" />,
});
