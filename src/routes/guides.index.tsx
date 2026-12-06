import { createFileRoute } from "@tanstack/react-router";
import { GuidesHub } from "@/components/guides/GuidePage";

// Тексты статей (около 100 КБ gzip) подгружаем только на страницах статей и FAQ, а не в общий бандл сайта.
export const Route = createFileRoute("/guides/")({
  loader: async () => (await import("@/lib/guides-meta")).hubHead("ru"),
  head: ({ loaderData }) => loaderData ?? {},
  component: () => <GuidesHub lang="ru" />,
});
