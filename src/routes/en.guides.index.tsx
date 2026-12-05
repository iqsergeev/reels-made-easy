import { createFileRoute } from "@tanstack/react-router";
import { GuidesHub } from "@/components/guides/GuidePage";
import { hubHead } from "@/lib/guides-meta";

export const Route = createFileRoute("/en/guides/")({
  head: () => hubHead("en"),
  component: () => <GuidesHub lang="en" />,
});
