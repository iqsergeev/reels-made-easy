import { createFileRoute, notFound } from "@tanstack/react-router";
import { ProductPage } from "@/components/landing/site/ProductPage";
import { isProduct, isFormat, siteCopy } from "@/components/landing/site/copy";
import { langFromHeadMatches, pageHead } from "@/lib/page-meta";

export const Route = createFileRoute("/products/$slug")({
  loader: ({ params }) => {
    if (!isProduct(params.slug)) throw notFound();
    return params.slug;
  },
  head: ({ matches, loaderData: id }) => {
    if (!id) return {};
    const lang = langFromHeadMatches(matches);
    const c = siteCopy[lang];
    const p = isFormat(id) ? c.formats[id] : c.system[id];
    return pageHead("home", lang, {
      path: "/products/" + id,
      title: p.label + " | xReels",
      description: p.description,
    });
  },
  component: ProductRoute,
});
function ProductRoute() {
  const id = Route.useLoaderData();
  return <ProductPage id={id} />;
}
