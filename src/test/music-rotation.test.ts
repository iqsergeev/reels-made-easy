import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MUSIC_HISTORY_KEPT,
  MUSIC_NO_REPEAT_WINDOW,
  musicMoodQueries,
  musicSeed,
  parseMusicHistory,
  pickFreshTrack,
  pushMusicHistory,
  recentMusicIds,
  type MusicHistoryEntry,
} from "@/lib/autopilot-music";
import { resolveAutopilotPublishMusic, type MusicCatalogCache } from "@/lib/autopilot-music.server";

afterEach(() => {
  vi.unstubAllGlobals();
});

const ids = (n: number) => Array.from({ length: n }, (_, i) => `t${i + 1}`);
const id = (t: string) => t;

/** Публикуем подряд n роликов, как автопубликация: история растёт, новые первыми. */
function publish(tracks: string[], n: number): string[] {
  let history: MusicHistoryEntry[] = [];
  const picked: string[] = [];
  for (let i = 0; i < n; i++) {
    const t = pickFreshTrack(
      tracks,
      id,
      recentMusicIds(history, "instagram"),
      musicSeed(`out-${i}`),
    )!;
    picked.push(t);
    history = pushMusicHistory(history, [{ id: t, platform: "instagram", at: "" }]);
  }
  return picked;
}

describe("music rotation", () => {
  it("never repeats a track among the last N reels when the library is big enough", () => {
    const picked = publish(ids(20), 60);
    for (let i = 0; i < picked.length; i++) {
      const window = picked.slice(Math.max(0, i - MUSIC_NO_REPEAT_WINDOW), i);
      expect(window).not.toContain(picked[i]);
    }
  });

  it("uses many different tracks, not the same one every time", () => {
    const picked = publish(ids(20), 40);
    expect(new Set(picked).size).toBeGreaterThanOrEqual(15);
  });

  it("with a tiny library still never plays the same track twice in a row", () => {
    for (const size of [2, 3, 5]) {
      const picked = publish(ids(size), 30);
      for (let i = 1; i < picked.length; i++) expect(picked[i]).not.toBe(picked[i - 1]);
      expect(new Set(picked).size).toBe(size);
    }
  });

  it("handles one track and an empty catalog", () => {
    expect(pickFreshTrack(["only"], id, ["only"], 7)).toBe("only");
    expect(pickFreshTrack([], id, [], 1)).toBeNull();
  });

  it("ignores duplicates in the catalog", () => {
    const picked = publish(["a", "a", "b", "b", "c"], 9);
    for (let i = 1; i < picked.length; i++) expect(picked[i]).not.toBe(picked[i - 1]);
  });

  it("keeps the history short and parses only valid entries", () => {
    let h: MusicHistoryEntry[] = [];
    for (let i = 0; i < 50; i++)
      h = pushMusicHistory(h, [{ id: `x${i}`, platform: "tiktok", at: "" }]);
    expect(h).toHaveLength(MUSIC_HISTORY_KEPT);
    expect(h[0]!.id).toBe("x49");
    expect(
      parseMusicHistory([
        { id: "1", platform: "instagram" },
        { id: "", platform: "tiktok" },
        "bad",
        { id: "2", platform: "x" },
      ]),
    ).toEqual([{ id: "1", platform: "instagram", at: "" }]);
    expect(parseMusicHistory(null)).toEqual([]);
  });

  it("picks mood words by direction and type of reel", () => {
    expect(musicMoodQueries("realty")).toContain("chill");
    expect(musicMoodQueries("mlm")).toContain("motivation");
    expect(musicMoodQueries("blog", true)).toContain("cinematic");
  });
});

describe("resolveAutopilotPublishMusic rotation", () => {
  it("asks the catalog once per run, adds mood tracks and picks different tracks for consecutive reels", async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        calls.push(String(url));
        const mood = String(url).includes("q=chill");
        const audio = Array.from({ length: mood ? 5 : 10 }, (_, i) => ({
          audioId: mood ? `9${i}` : `1${i}`,
          title: `T${i}`,
          artist: "A",
          durationInMs: 30000,
        }));
        return new Response(JSON.stringify({ audio }), { status: 200 });
      }),
    );
    const catalog: MusicCatalogCache = {};
    let history: MusicHistoryEntry[] = [];
    const picked: string[] = [];
    for (let i = 0; i < 6; i++) {
      const res = await resolveAutopilotPublishMusic({
        key: "k",
        setting: { mode: "trending", keepVideoSound: false, track: null },
        instagramAccountId: "ig1",
        tiktokAccountId: null,
        recent: { instagram: recentMusicIds(history, "instagram"), tiktok: [] },
        seed: 0,
        mood: "chill",
        catalog,
      });
      const audioId = res.picked?.instagram;
      expect(audioId).toBeTruthy();
      expect(res.instagramAudio?.audioId).toBe(audioId);
      picked.push(audioId!);
      history = pushMusicHistory(history, [{ id: audioId!, platform: "instagram", at: "" }]);
    }
    // Тренды + настроение - два запроса на весь запуск, а не на каждый ролик.
    expect(calls).toHaveLength(2);
    expect(new Set(picked).size).toBe(6);
  });

  it("keeps the old cycle when no history is passed (backward compatible)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              audio: [
                { audioId: "11", title: "A" },
                { audioId: "12", title: "B" },
              ],
            }),
            { status: 200 },
          ),
      ),
    );
    const res = await resolveAutopilotPublishMusic({
      key: "k",
      setting: { mode: "trending", keepVideoSound: false, track: null },
      instagramAccountId: "ig1",
      tiktokAccountId: null,
      index: 1,
    });
    expect(res.instagramAudio?.audioId).toBe("12");
  });
});

describe("migration 0050", () => {
  it("adds unpack columns and the music history, server-only writes", () => {
    const sql = readFileSync("drizzle/migrations/0050_full_unpack.sql", "utf8");
    expect(sql).toMatch(/unpack_answers jsonb/);
    expect(sql).toMatch(/unpack_profile jsonb/);
    expect(sql).toMatch(/unpack_completed_at timestamptz/);
    expect(sql).toMatch(/music_recent jsonb NOT NULL DEFAULT '\[\]'::jsonb/);
    expect(sql).not.toMatch(/GRANT (UPDATE|INSERT)/i);
    const journal = JSON.parse(readFileSync("drizzle/migrations/meta/_journal.json", "utf8")) as {
      entries: { idx: number; tag: string }[];
    };
    expect(journal.entries.find((e) => e.idx === 50)).toMatchObject({
      idx: 50,
      tag: "0050_full_unpack",
    });
  });
});
