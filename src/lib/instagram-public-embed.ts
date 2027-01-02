export type InstagramEmbedProfile = {
  title: string;
  description: string;
  private: boolean;
};

/** Публичная страница встраивания профиля Instagram. */
export function parseInstagramEmbed(
  html: string,
  handle: string,
): InstagramEmbedProfile | null {
  if (!html) return null;
  const re = /"contextJSON"\s*:\s*("(?:[^"\\]|\\.)*")/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    try {
      const inner = JSON.parse(m[1]!) as string;
      const data = JSON.parse(inner) as {
        context?: {
          username?: string;
          full_name?: string | null;
          followers_count?: number | null;
          posts_count?: number | null;
          is_private?: boolean;
          graphql_media?: {
            shortcode_media?: {
              __typename?: string;
              is_video?: boolean;
              owner?: { is_private?: boolean };
              edge_media_to_caption?: { edges?: { node?: { text?: string } }[] };
            };
          }[];
        } | null;
      };
      const c = data?.context;
      if (!c || typeof c.username !== "string" || c.username.toLowerCase() !== handle.toLowerCase()) continue;
      const media = Array.isArray(c.graphql_media) ? c.graphql_media.map((x) => x?.shortcode_media).filter(Boolean) : [];
      const isPrivate = c.is_private === true || media.some((x) => x?.owner?.is_private === true);
      const name = typeof c.full_name === "string" && c.full_name.trim() ? c.full_name.trim() : c.username;
      const captions: string[] = [];
      for (const item of media) {
        for (const edge of item?.edge_media_to_caption?.edges ?? []) {
          const t = edge?.node?.text;
          if (typeof t === "string" && t.trim()) captions.push(t.replace(/\s+/g, " ").trim().slice(0, 400));
        }
      }
      const lines = [
        typeof c.followers_count === "number" ? "Подписчиков: " + String(c.followers_count) : "",
        typeof c.posts_count === "number" ? "Публикаций: " + String(c.posts_count) : "",
        media.length
          ? "Среди последних открытых публикаций: " +
            String(media.filter((x) => x?.is_video).length) +
            " видео из " +
            String(media.length)
          : "",
        ...captions.slice(0, 6).map((t, i) => "Публикация " + String(i + 1) + ": " + t),
      ].filter(Boolean);
      if (!lines.length && !isPrivate) return null;
      return { title: name + " (@" + c.username + ")", description: lines.join("\n"), private: isPrivate };
    } catch {
      // Другой блок страницы может содержать нужные данные.
    }
  }
  return null;
}
