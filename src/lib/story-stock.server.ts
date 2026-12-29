/**
 * Свободные стоковые фото и музыка для сюжетного ролика.
 * Берём только CC0 и общественное достояние, происхождение и лицензию сохраняем в проекте.
 */
import { gunzipSync } from "node:zlib";
import type { StoryMusicId } from "./story-video";

const UA = "xReels/1.0 (https://xreels.one)";
const API = "https://commons.wikimedia.org/w/api.php";

export type StockPhoto = {
  key: string;
  title: string;
  url: string;
  pageUrl: string;
  author: string;
  license: string;
  licenseUrl: string;
  width: number;
  height: number;
};

let catalog: { file: string; words: string[]; title: string }[] | null = null;

function stem(w: string): string {
  if (w.endsWith("ies") && w.length > 4) return w.slice(0, -3) + "y";
  if (w.endsWith("s") && !w.endsWith("ss") && w.length > 3) return w.slice(0, -1);
  return w;
}
function tokens(s: string): string[] {
  return s
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((w) => w.length > 2 && !STOP.has(w))
    .map(stem);
}
const STOP = new Set([
  "the",
  "and",
  "with",
  "for",
  "from",
  "into",
  "onto",
  "near",
  "over",
  "under",
  "photo",
  "image",
  "picture",
  "close",
  "closeup",
  "shot",
  "view",
  "unsplash",
  "jpg",
  "jpeg",
]);

async function loadCatalog() {
  if (catalog) return catalog;
  const { STORY_STOCK_CATALOG_GZ } = await import("./story-stock-catalog.server");
  const text = gunzipSync(Buffer.from(STORY_STOCK_CATALOG_GZ, "base64")).toString("utf8");
  catalog = text.split("\n").map((line) => {
    const file = line.endsWith("~") ? line.slice(0, -1) + " (Unsplash).jpg" : line;
    const title = file.replace(/\s*\(Unsplash[^)]*\).*$/, "").replace(/\.jpe?g$/i, "");
    return { file, title, words: tokens(title) };
  });
  return catalog;
}

/** Подбор по названию: совпадение всех слов запроса ценится выше. */
export async function searchStockTitles(query: string, limit = 6, theme = ""): Promise<string[]> {
  const q = [...new Set(tokens(query))];
  if (!q.length) return [];
  const list = await loadCatalog();
  const th = tokens(theme);
  const scored: { file: string; score: number }[] = [];
  for (const item of list) {
    let hit = 0;
    for (const w of q) if (item.words.includes(w)) hit++;
    if (!hit) continue;
    const bonus = th.some((w) => item.words.includes(w)) ? 6 : 0;
    scored.push({
      file: item.file,
      score: hit * 10 + bonus - item.words.length * 0.4 + (item.words[0] === q[0] ? 1 : 0),
    });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.file);
}

const strip = (v: unknown) =>
  String(v ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
async function getJson(url: string): Promise<Json | null> {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, {
        headers: { "User-Agent": UA },
        signal: AbortSignal.timeout(12_000),
      });
      if (r.ok) {
        const j = (await r.json()) as Json;
        if (!j?.error) return j;
      }
    } catch {
      /* повтор */
    }
    await new Promise((res) => setTimeout(res, 400 * (i + 1)));
  }
  return null;
}

export function isFreeLicense(code: string, attribution: string, restrictions: string): boolean {
  const c = code.toLowerCase();
  return (
    (c === "cc0" || c === "pd" || c.startsWith("pd-")) &&
    attribution !== "true" &&
    !restrictions.trim()
  );
}

export async function resolveStockPhotos(files: readonly string[]): Promise<StockPhoto[]> {
  const out: StockPhoto[] = [];
  for (let i = 0; i < files.length; i += 40) {
    const chunk = files.slice(i, i + 40);
    const p = new URLSearchParams({
      action: "query",
      format: "json",
      prop: "imageinfo",
      iiprop: "url|size|mime|extmetadata",
      iiurlwidth: "1920",
      titles: chunk.map((f) => "File:" + f).join("|"),
    });
    const j = await getJson(API + "?" + p.toString());
    const pages = Object.values((j?.query?.pages ?? {}) as Record<string, Json>);
    for (const page of pages) {
      const info = page.imageinfo?.[0];
      if (!info || info.mime !== "image/jpeg") continue;
      const m = info.extmetadata ?? {};
      const val = (k: string) => String(m[k]?.value ?? "");
      if (!isFreeLicense(val("License"), val("AttributionRequired"), val("Restrictions"))) continue;
      if (Math.min(info.width, info.height) < 900) continue;
      const url = String(info.thumburl || info.url).split("?")[0]!;
      out.push({
        key: String(page.pageid),
        title: String(page.title)
          .replace(/^File:/, "")
          .replace(/\s*\(Unsplash[^)]*\).*$/, ""),
        url,
        pageUrl: String(info.descriptionurl ?? ""),
        author: strip(val("Artist")).slice(0, 160),
        license: val("LicenseShortName") || val("License"),
        licenseUrl: val("LicenseUrl"),
        width: Number(info.width),
        height: Number(info.height),
      });
    }
  }
  const order = new Map(files.map((f, i) => [f.replace(/\s*\(Unsplash[^)]*\).*$/, ""), i]));
  return out.sort((a, b) => (order.get(a.title) ?? 999) - (order.get(b.title) ?? 999));
}

/** Запасной поиск по библиотеке, если в каталоге мало совпадений. */
export async function searchStockLive(query: string, limit = 12): Promise<string[]> {
  const q = encodeURIComponent(`${query} filetype:bitmap haswbstatement:P275=Q6938433`);
  const j = await getJson(
    `https://commons.wikimedia.org/w/rest.php/v1/search/page?q=${q}&limit=${limit}`,
  );
  return ((j?.pages ?? []) as { key: string }[])
    .map((p) => p.key.replace(/^File:/, "").replace(/_/g, " "))
    .filter((f) => /\.jpe?g$/i.test(f) && !/MET |museum|painting|map|logo/i.test(f));
}

export async function downloadStock(
  url: string,
  maxBytes = 12 * 1024 * 1024,
): Promise<Uint8Array | null> {
  if (!/^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(url)) return null;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, {
        headers: { "User-Agent": UA },
        signal: AbortSignal.timeout(20_000),
      });
      if (r.ok) {
        const b = new Uint8Array(await r.arrayBuffer());
        return b.byteLength > 1000 && b.byteLength <= maxBytes ? b : null;
      }
      if (r.status === 404) return null;
    } catch {
      /* повтор */
    }
    await new Promise((res) => setTimeout(res, 600 * (i + 1)));
  }
  return null;
}

const MUSIC_BASE = "https://upload.wikimedia.org/wikipedia/commons/";
export const STORY_MUSIC_TRACKS: Record<StoryMusicId, { file: string; path: string }> = {
  soft: { file: "Loyalty_Freak_Music_-_06_-_Softly.ogg", path: "0/0b/" },
  light: { file: "Loyalty_Freak_Music_-_04_-_Sweet_Sun.ogg", path: "8/8f/" },
  chill: { file: "Loyalty_Freak_Music_-_06_-_Take_A_Break.ogg", path: "d/dc/" },
  drive: { file: "Loyalty_Freak_Music_-_13_-_Work.ogg", path: "b/bb/" },
};

export function storyMusicSource(id: StoryMusicId) {
  const t = STORY_MUSIC_TRACKS[id];
  return {
    url: MUSIC_BASE + t.path + t.file,
    pageUrl: "https://commons.wikimedia.org/wiki/File:" + t.file,
    author: "Loyalty Freak Music",
    license: "CC0",
    licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
  };
}
