import { createFileRoute } from "@tanstack/react-router";
import { GuidesHub } from "@/components/guides/GuidePage";

// Тексты статей (около 100 КБ gzip) подгружаем только на страницах статей и FAQ, а не в общий бандл сайта.
export const Route = createFileRoute("/en/guides/")({
  loader: async () => (await import("@/lib/guides-meta")).hubHead("en"),
  head: ({ loaderData }) => loaderData ?? {},
  component: () => <GuidesHub lang="en" />,
});
