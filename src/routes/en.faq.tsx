import { createFileRoute } from "@tanstack/react-router";
import { ProductFaq } from "@/components/guides/GuidePage";

// Тексты статей (около 100 КБ gzip) подгружаем только на страницах статей и FAQ, а не в общий бандл сайта.
export const Route = createFileRoute("/en/faq")({
  loader: async () => (await import("@/lib/guides-meta")).faqHead("en"),
  head: ({ loaderData }) => loaderData ?? {},
  component: () => <ProductFaq lang="en" />,
});
