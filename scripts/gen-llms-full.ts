import { writeFileSync } from "node:fs";
import { GUIDES, PRODUCT_FAQ, faqPath, guidePath } from "../src/lib/guides-content";
import { guideUpdated } from "../src/lib/guide-dates";

const O = "https://xreels.one";
const llms = (await import("node:fs")).readFileSync("public/llms.txt", "utf8");
const head = llms.split("## Guides (Russian)")[0]!.trimEnd();
const out: string[] = [head, "", "## Questions and answers about xReels", ""];
for (const f of PRODUCT_FAQ.ru) out.push("### " + f.q, "", f.a, "");
out.push("Source: " + O + faqPath("ru"), "");
out.push("## Guides with short answers (Russian)", "");
for (const g of GUIDES.ru) {
  out.push("### " + g.h1, "", "URL: " + O + guidePath("ru", g.slug), "Updated: " + guideUpdated(g.slug), "", g.lead, "");
  if (g.faq.length) for (const f of g.faq) out.push("- " + f.q + " " + f.a);
  if (g.faq.length) out.push("");
}
out.push("## Guides with short answers (English)", "");
for (const g of GUIDES.en) {
  out.push("### " + g.h1, "", "URL: " + O + guidePath("en", g.slug), "Updated: " + guideUpdated(g.slug), "", g.lead, "");
  if (g.faq.length) for (const f of g.faq) out.push("- " + f.q + " " + f.a);
  if (g.faq.length) out.push("");
}
const NL = String.fromCharCode(10);
writeFileSync("public/llms-full.txt", out.join(NL).replace(new RegExp(NL + "{3,}", "g"), NL + NL) + NL);
console.log("ok", out.length);
