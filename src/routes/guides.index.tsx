import { createFileRoute } from "@tanstack/react-router";
import { GuidesHub } from "@/components/guides/GuidePage";
import { hubHead } from "@/lib/guides-meta";

export const Route = createFileRoute("/guides/")({
  head: () => hubHead("ru"),
  component: () => <GuidesHub lang="ru" />,
});
