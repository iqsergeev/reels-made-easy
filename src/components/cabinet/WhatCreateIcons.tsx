/**
 * ПРЕВЬЮ (не для прода): 4 варианта иконок блока «Что создаём?» на телефоне.
 * Включается только параметром адреса ?wcicons=flat|3d|outline|mono, без параметра вид прежний.
 * 1 flat - плоские минималистичные; 2 3d - объёмные; 3 outline - контурные с акцентом; 4 mono - монохром с цветным акцентом.
 * Акценты - бирюзовый/синий/зелёный/голубой, без фиолетового и жёлтого.
 */
import { useSyncExternalStore, type ReactNode } from "react";
import type { ProductionKind } from "./ProductionStart";

export type WhatCreateIconVariant = "flat" | "3d" | "outline" | "mono";
const noopSubscribe = () => () => {};
function readIconVariant(): WhatCreateIconVariant | null {
  if (typeof window === "undefined") return null;
  const v = new URLSearchParams(window.location.search).get("wcicons");
  return v === "flat" || v === "3d" || v === "outline" || v === "mono" ? v : null;
}
export function useWhatCreateIconVariant(): WhatCreateIconVariant | null {
  return useSyncExternalStore(noopSubscribe, readIconVariant, () => null);
}

type Accent = { main: string; light: string; dark: string; soft: string };
const ACCENT: Record<ProductionKind, Accent> = {
  expert: { main: "#0d9488", light: "#2dd4bf", dark: "#115e59", soft: "#ccfbf1" },
  backing: { main: "#0284c7", light: "#38bdf8", dark: "#075985", soft: "#e0f2fe" },
  images: { main: "#059669", light: "#34d399", dark: "#065f46", soft: "#d1fae5" },
  neural: { main: "#0891b2", light: "#22d3ee", dark: "#155e75", soft: "#cffafe" },
  carousels: { main: "#2563eb", light: "#60a5fa", dark: "#1e3a8a", soft: "#dbeafe" },
};

/** Плоские залитые силуэты (поле 24x24), детали вырезаны правилом evenodd. */
const FLAT: Record<ProductionKind, ReactNode> = {
  expert: (
    <>
      <circle cx="12" cy="7.5" r="4" />
      <path d="M4 20.2c0-4 3.6-6.7 8-6.7s8 2.7 8 6.7a.8.8 0 0 1-.8.8H4.8a.8.8 0 0 1-.8-.8Z" />
    </>
  ),
  backing: (
    <path
      fillRule="evenodd"
      d="M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm.5 2v2.2h2V5h-2Zm11 0v2.2h2V5h-2Zm-11 5.9v2.2h2v-2.2h-2Zm11 0v2.2h2v-2.2h-2Zm-11 5.9V19h2v-2.2h-2Zm11 0V19h2v-2.2h-2ZM9.5 5v14h5V5h-5Z"
    />
  ),
  images: (
    <path
      fillRule="evenodd"
      d="M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm11 3.2a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4ZM5 18h14v-1.2l-4.3-5.2-3.2 3.9-2-2.3L5 17.4V18Z"
    />
  ),
  neural: (
    <>
      <path d="M10.2 2.5c.6 4.4 2.7 6.5 7.1 7.1-4.4.6-6.5 2.7-7.1 7.1-.6-4.4-2.7-6.5-7.1-7.1 4.4-.6 6.5-2.7 7.1-7.1Z" />
      <path d="M18 14.5c.3 2.1 1.3 3.1 3.4 3.4-2.1.3-3.1 1.3-3.4 3.4-.3-2.1-1.3-3.1-3.4-3.4 2.1-.3 3.1-1.3 3.4-3.4Z" />
    </>
  ),
  carousels: (
    <>
      <rect x="2.5" y="7" width="2.6" height="10" rx="1.3" />
      <rect x="18.9" y="7" width="2.6" height="10" rx="1.3" />
      <rect x="7" y="3.5" width="10" height="17" rx="2" />
    </>
  ),
};

/** Контурные версии (поле 24x24). base - монохромный контур, accent - деталь акцентного цвета. */
const LINE: Record<ProductionKind, { base: ReactNode; accent: ReactNode }> = {
  expert: {
    base: (
      <>
        <circle cx="11" cy="8" r="3.8" />
        <path d="M3.8 20.5c0-3.8 3.2-6.3 7.2-6.3s7.2 2.5 7.2 6.3" />
      </>
    ),
    accent: <path d="M19.5 2.5v4M17.5 4.5h4" strokeWidth="2" />,
  },
  backing: {
    base: (
      <>
        <rect x="3" y="3.5" width="18" height="17" rx="2" />
        <path d="M7.5 3.5v17M16.5 3.5v17" />
        <path d="M3 8.5h4.5M3 15.5h4.5M16.5 8.5H21M16.5 15.5H21" />
      </>
    ),
    accent: <path d="M10.3 12h3.4" strokeWidth="2.2" />,
  },
  images: {
    base: (
      <>
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <path d="m3.5 17.5 5-5.5 3.3 3.6 2.7-3 6 5.4" />
      </>
    ),
    accent: <circle cx="16" cy="9" r="1.7" fill="currentColor" stroke="none" />,
  },
  neural: {
    base: <path d="M10 3c.6 4.2 2.6 6.2 6.8 6.8-4.2.6-6.2 2.6-6.8 6.8-.6-4.2-2.6-6.2-6.8-6.8C7.4 9.2 9.4 7.2 10 3Z" />,
    accent: <path d="M18 14.5c.3 1.9 1.2 2.8 3.1 3.1-1.9.3-2.8 1.2-3.1 3.1-.3-1.9-1.2-2.8-3.1-3.1 1.9-.3 2.8-1.2 3.1-3.1Z" fill="currentColor" stroke="none" />,
  },
  carousels: {
    base: (
      <>
        <rect x="7" y="3.5" width="10" height="17" rx="2" />
        <path d="M3.5 7v10M20.5 7v10" />
      </>
    ),
    accent: <path d="M10 15.5h4" strokeWidth="2.2" />,
  },
};

export function WhatCreateIcon({ kind, variant }: { kind: ProductionKind; variant: WhatCreateIconVariant }) {
  const a = ACCENT[kind];
  const gid = `wc3d-${kind}`;
  return (
    <span
      data-wc-icon={variant}
      aria-hidden="true"
      className="inline-flex size-12 shrink-0 items-center justify-center lg:hidden"
      style={{ width: 48, height: 48 }}
    >
      {variant === "flat" && (
        <svg viewBox="0 0 24 24" width="34" height="34" fill="currentColor" className="text-foreground">
          {FLAT[kind]}
        </svg>
      )}
      {variant === "3d" && (
        <svg viewBox="0 0 48 48" width="48" height="48">
          <defs>
            <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor={a.light} />
              <stop offset="0.55" stopColor={a.main} />
              <stop offset="1" stopColor={a.dark} />
            </linearGradient>
            <linearGradient id={gid + "-g"} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#ffffff" stopOpacity="0.6" />
              <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
            </linearGradient>
          </defs>
          <ellipse cx="24" cy="45" rx="15" ry="2.2" fill="#000" fillOpacity="0.18" />
          <rect x="5" y="6" width="38" height="38" rx="12" fill={a.dark} />
          <rect x="5" y="2.5" width="38" height="38" rx="12" fill={`url(#${gid})`} />
          <path d="M9 14.5c0-5.5 4-9.5 9.5-9.5h11c5.5 0 9.5 4 9.5 9.5v1.5c-4.5 3.2-10 4.6-15.5 4.2C18 19.8 13 18 9 15.5v-1Z" fill={`url(#${gid}-g)`} />
          <g transform="translate(12.5 10.5) scale(0.96)" fill="#0f172a" fillOpacity="0.28">
            <g transform="translate(0 1.3)">{FLAT[kind]}</g>
          </g>
          <g transform="translate(12.5 10.5) scale(0.96)" fill="#ffffff">
            {FLAT[kind]}
          </g>
        </svg>
      )}
      {variant === "outline" && (
        <svg viewBox="0 0 48 48" width="48" height="48">
          <rect x="1" y="1" width="46" height="46" rx="14" fill={a.main} fillOpacity="0.08" stroke={a.main} strokeOpacity="0.5" strokeWidth="1.5" />
          <g transform="translate(10 10) scale(1.17)" fill="none" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <g className="stroke-foreground">{LINE[kind].base}</g>
            <g stroke={a.main} style={{ color: a.main }}>
              {LINE[kind].accent}
            </g>
          </g>
        </svg>
      )}
      {variant === "mono" && (
        <svg viewBox="0 0 48 48" width="48" height="48">
          <rect x="0" y="0" width="48" height="48" rx="14" className="fill-muted" />
          <g transform="translate(11 11) scale(1.08)">
            <g className="fill-foreground">{FLAT[kind]}</g>
            <g fill={a.main} style={{ color: a.main }}>
              {kind === "expert" && <circle cx="19.5" cy="4.5" r="2.2" />}
              {kind === "backing" && <rect x="9.5" y="5" width="5" height="3" rx="1" />}
              {kind === "images" && <circle cx="16" cy="8.9" r="1.9" />}
              {kind === "neural" && (
                <path d="M18 14.5c.3 2.1 1.3 3.1 3.4 3.4-2.1.3-3.1 1.3-3.4 3.4-.3-2.1-1.3-3.1-3.4-3.4 2.1-.3 3.1-1.3 3.4-3.4Z" />
              )}
              {kind === "carousels" && <rect x="9.5" y="15.2" width="5" height="1.8" rx=".9" />}
            </g>
          </g>
        </svg>
      )}
    </span>
  );
}
