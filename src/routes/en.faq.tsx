import { createFileRoute } from "@tanstack/react-router";
import { ProductFaq } from "@/components/guides/GuidePage";
import { faqHead } from "@/lib/guides-meta";

export const Route = createFileRoute("/en/faq")({
  head: () => faqHead("en"),
  component: () => <ProductFaq lang="en" />,
});
