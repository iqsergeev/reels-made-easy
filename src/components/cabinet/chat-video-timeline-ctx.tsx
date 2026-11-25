import { createContext, isValidElement, type ComponentType, type ReactElement, type ReactNode } from "react";
import type { ChatJob } from "@/lib/chat-jobs";

export type ChatVideoTimelineApi = {
  jobs: ChatJob[];
  JobBlock: ComponentType<{ job: ChatJob }>;
  afterJobs: ReactNode;
};

export const ChatVideoTimelineCtx = createContext<ChatVideoTimelineApi | null>(null);

export function isTimelineHost(node: ReactNode): node is ReactElement<{ wrap?: ReactNode }> {
  return isValidElement(node) && typeof node.type !== "string" && Boolean((node.type as { wrapsTimeline?: boolean }).wrapsTimeline);
}
