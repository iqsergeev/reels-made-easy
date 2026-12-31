import { createFileRoute } from "@tanstack/react-router";
import { AboutPage } from "@/components/guides/InfoPage";
import { infoHead } from "@/lib/info-meta";

export const Route = createFileRoute("/en/about")({
  head: () => infoHead("about", "en"),
  component: () => <AboutPage lang="en" />,
});
