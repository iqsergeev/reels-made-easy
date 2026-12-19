import type { ContentSlot } from "./content-models";
import { clampVideoSettings, defaultVideoSettings, type VideoCardSettings } from "./video-studio";

export const VIDEO_CHAT_KIND = "video_studio" as const;
const VIDEO_CHAT_TITLE_MAX = 45;
const MAX_ENTRIES = 50;
const ALLOWED_SLOTS = new Set<ContentSlot>(["firstFrame", "lastFrame", "imageRefs", "videoRefs", "audioRefs"]);
const ALLOWED_STATUS = new Set(["queued", "processing", "ready", "failed"] as const);

export type VideoChatSlotRef = {
  name: string;
  ref: string;
};

export type VideoChatGenerationStatus = "queued" | "processing" | "ready" | "failed";

export type VideoChatEntry = {
  id: string;
  user: string;
  reply: string;
  prompt: string;
  settings: VideoCardSettings;
  refs: Partial<Record<ContentSlot, VideoChatSlotRef>>;
  state: "draft" | "sent";
  itemId?: string;
  videoUrl?: string;
  status?: VideoChatGenerationStatus;
  error?: string;
};

export type VideoChatPayload = {
  kind: typeof VIDEO_CHAT_KIND;
  version: 1;
  entries: VideoChatEntry[];
};

function str(v: unknown, max: number): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

function cleanRefs(raw: unknown): Partial<Record<ContentSlot, VideoChatSlotRef>> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Partial<Record<ContentSlot, VideoChatSlotRef>> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!ALLOWED_SLOTS.has(k as ContentSlot)) continue;
    if (!v || typeof v !== "object" || Array.isArray(v)) continue;
    const rec = v as Record<string, unknown>;
    const name = str(rec["name"], 200);
    const ref = str(rec["ref"], 1500);
    if (name && ref) out[k as ContentSlot] = { name, ref };
  }
  return out;
}

function cleanSettings(raw: unknown, fallbackUser: string): VideoCardSettings {
  const base = defaultVideoSettings(fallbackUser);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;
  const r = raw as Record<string, unknown>;
  return clampVideoSettings({
    model: typeof r["model"] === "string" && r["model"].trim() ? r["model"].trim().slice(0, 80) : base.model,
    duration: typeof r["duration"] === "number" && Number.isFinite(r["duration"]) ? Math.round(r["duration"]) : base.duration,
    aspect: typeof r["aspect"] === "string" && r["aspect"].trim() ? r["aspect"].trim().slice(0, 20) : base.aspect,
    quality: typeof r["quality"] === "string" && r["quality"].trim() ? r["quality"].trim().slice(0, 20) : base.quality,
    sound: typeof r["sound"] === "boolean" ? r["sound"] : base.sound,
  });
}

function cleanEntry(raw: unknown): VideoChatEntry | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const id = str(r["id"], 100);
  const user = str(r["user"], 2000);
  if (!id || !user) return null;
  const prompt = str(r["prompt"], 4000) || user;
  const reply = str(r["reply"], 500);
  const state: "draft" | "sent" = r["state"] === "sent" ? "sent" : "draft";
  const itemId = str(r["itemId"], 120);
  const videoUrl = str(r["videoUrl"], 2000);
  const statusRaw = typeof r["status"] === "string" ? r["status"] : "";
  const status = ALLOWED_STATUS.has(statusRaw as VideoChatGenerationStatus)
    ? (statusRaw as VideoChatGenerationStatus)
    : undefined;
  const error = str(r["error"], 300);
  return {
    id,
    user,
    reply,
    prompt,
    settings: cleanSettings(r["settings"], user),
    refs: cleanRefs(r["refs"]),
    state,
    ...(itemId ? { itemId } : {}),
    ...(videoUrl ? { videoUrl } : {}),
    ...(status ? { status } : {}),
    ...(error ? { error } : {}),
  };
}

export function isVideoChatTurns(raw: unknown): raw is VideoChatPayload {
  return Boolean(
    raw &&
      typeof raw === "object" &&
      !Array.isArray(raw) &&
      (raw as Record<string, unknown>)["kind"] === VIDEO_CHAT_KIND,
  );
}

export function parseVideoChatEntries(raw: unknown): VideoChatEntry[] {
  const list = isVideoChatTurns(raw)
    ? raw.entries
    : Array.isArray(raw)
      ? raw
      : [];
  if (!Array.isArray(list)) return [];
  return list
    .map(cleanEntry)
    .filter((entry): entry is VideoChatEntry => entry !== null)
    .slice(-MAX_ENTRIES);
}

export function buildVideoChatPayload(entries: readonly VideoChatEntry[]): VideoChatPayload {
  return {
    kind: VIDEO_CHAT_KIND,
    version: 1,
    entries: parseVideoChatEntries(entries),
  };
}

export function videoChatTitle(entries: readonly { user: string }[]): string {
  const first = entries.find((e) => e.user.trim());
  if (!first) return "";
  const text = first.user.replace(/\s+/g, " ").trim();
  return text.length > VIDEO_CHAT_TITLE_MAX
    ? `${text.slice(0, VIDEO_CHAT_TITLE_MAX - 1).trimEnd()}…`
    : text;
}
