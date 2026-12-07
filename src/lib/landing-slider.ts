/** Скриншоты разделов кабинета (public/landing-slider/*.webp) в том же порядке, что и tourSlides. */
export const LANDING_SLIDER_SHOTS = [
  "chat",
  "unpack",
  "studio",
  "library",
  "mediaplan",
  "stats",
  "socials",
  "referral",
] as const;

export type LandingSliderShot = (typeof LANDING_SLIDER_SHOTS)[number];

/** Query, чтобы браузер не держал старые скрины с «Хитрые Reels.» в шапке макета. */
export const LANDING_SLIDER_VERSION = "201";

export function landingSliderSrc(name: LandingSliderShot | (typeof LANDING_SLIDER_SHOTS)[number] | string): string {
  return `/landing-slider/${name}.webp?v=${LANDING_SLIDER_VERSION}`;
}
