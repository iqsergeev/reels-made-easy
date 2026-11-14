/** Media fragment so Safari and Chrome paint a frame before the user hits play. */
export const VIDEO_PREVIEW_TIME = 0.001;

/**
 * Appends `#t=0.001` to a video URL so the first frame shows as a preview.
 * Leaves an existing fragment alone (signed URLs normally have only a query).
 */
export function videoPreviewSrc(url: string, time = VIDEO_PREVIEW_TIME): string {
  if (!url || url.includes("#")) return url;
  return `${url}#t=${time}`;
}
