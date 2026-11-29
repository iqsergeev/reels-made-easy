/**
 * Стенд для e2e: окно «Куда опубликовать» на выдуманных данных, без входа и без соцсетей.
 * Параметры адреса: accounts=multi|single, children=1 (блок «день и время»), lang=ru|en.
 */
import { createRoot } from "react-dom/client";
import "@/styles.css";
import { PublishTargetsDialog } from "@/components/cabinet/PublishTargetsDialog";
import { PublishAccessContext } from "@/components/cabinet/publish-access-context";
import { LangProvider } from "@/lib/i18n";
import type { InstagramMusicApi, MusicTrack } from "@/lib/instagram-music";
import type { SocialAccountItem } from "@/lib/social-accounts";

const params = new URLSearchParams(location.search);
const multi = params.get("accounts") !== "single";
const lang = params.get("lang") === "en" ? "en" : "ru";

const account = (
  id: string,
  platform: "instagram" | "tiktok",
  username: string,
  primary: boolean,
): SocialAccountItem => ({
  id,
  platform,
  username,
  autopilot: true,
  primary,
  connectedAt: "2026-11-01T10:00:00Z",
});

const socialAccounts: SocialAccountItem[] = multi
  ? [
      account("ig1", "instagram", "alexandr.sergeev.real.estate.moscow.official", true),
      account("ig2", "instagram", "sergeev_reels_second_account_2026", false),
      account("tt1", "tiktok", "avatarsergeev_longlonglonglonglongname", true),
    ]
  : [];

const tracks: MusicTrack[] = [
  {
    audioId: "1",
    title: "Summer Nights (Extended Radio Edit With A Very Long Title)",
    artist: "The Example Band feat. Another Very Long Artist Name",
    durationMs: 182000,
    previewUrl: "https://cdn.example/x.mp4",
    instagramUrl: null,
  },
  {
    audioId: "2",
    title: "Winter",
    artist: "Band Two",
    durationMs: null,
    previewUrl: null,
    instagramUrl: null,
  },
  {
    audioId: "3",
    title: "Supercalifragilisticexpialidocious_without_any_spaces_at_all_in_the_name",
    artist: "Band_Three_Without_Spaces_Either",
    durationMs: 1000,
    previewUrl: null,
    instagramUrl: "https://www.instagram.com/reels/audio/333/",
  },
];

const music: InstagramMusicApi = {
  search: async () => ({ ok: true, tracks }),
  reconnectFacebook: () => {},
};

function Harness() {
  return (
    <LangProvider initialLang={lang} initialSource="saved">
      <PublishAccessContext.Provider value={{ enforced: false, accounts: {}, socialAccounts }}>
        <PublishTargetsDialog
          open
          onOpenChange={() => {}}
          connected={{
            instagram: { username: "alexandr.sergeev.real.estate.moscow.official" },
            tiktok: { username: "avatarsergeev_longlonglonglonglongname" },
          }}
          mode="now"
          onConfirm={() => {}}
          music={music}
          reelsDefault={{ mode: "trial", graduation: "SS_PERFORMANCE" }}
        >
          {params.get("children") === "1" ? (
            <div className="flex gap-2">
              <input
                type="date"
                className="min-w-0 flex-1 rounded border p-2"
                defaultValue="2026-11-30"
              />
              <input
                type="time"
                className="min-w-0 flex-1 rounded border p-2"
                defaultValue="12:00"
              />
            </div>
          ) : null}
        </PublishTargetsDialog>
      </PublishAccessContext.Provider>
    </LangProvider>
  );
}

createRoot(document.getElementById("root")!).render(<Harness />);
