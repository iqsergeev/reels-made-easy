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
