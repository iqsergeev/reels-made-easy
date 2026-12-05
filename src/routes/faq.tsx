import { createFileRoute } from "@tanstack/react-router";
import { ProductFaq } from "@/components/guides/GuidePage";
import { faqHead } from "@/lib/guides-meta";

export const Route = createFileRoute("/faq")({
  head: () => faqHead("ru"),
  component: () => <ProductFaq lang="ru" />,
});
