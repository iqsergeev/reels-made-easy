import type { Guide } from "@/lib/guides-content";
import { CLUSTER_1_PLATFORMS } from "./cluster-1-platforms";
import { CLUSTER_2_OVERLAYS } from "./cluster-2-overlays";
import { CLUSTER_3_YAPPING } from "./cluster-3-yapping";
import { CLUSTER_4_MEDIAPLAN } from "./cluster-4-mediaplan";
import { CLUSTER_5_CONTENT_FACTORY } from "./cluster-5-content-factory";
import { CLUSTER_6_VIBECODING } from "./cluster-6-vibecoding";
import { CLUSTER_7_XREELS_FEATURES } from "./cluster-7-xreels-features";
import { CLUSTER_8_AI_MODELS } from "./cluster-8-ai-models";
import { AI_NEWS_GUIDES } from "./ai-news";

export const GEO_100_RU_GUIDES: Guide[] = [
  ...CLUSTER_1_PLATFORMS,
  ...CLUSTER_2_OVERLAYS,
  ...CLUSTER_3_YAPPING,
  ...CLUSTER_4_MEDIAPLAN,
  ...CLUSTER_5_CONTENT_FACTORY,
  ...CLUSTER_6_VIBECODING,
  ...CLUSTER_7_XREELS_FEATURES,
  ...CLUSTER_8_AI_MODELS,
  ...AI_NEWS_GUIDES,
];
