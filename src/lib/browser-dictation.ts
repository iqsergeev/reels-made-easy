/** Browser-native recognition only. No getUserMedia or app STT request in this path. */
export type BrowserResult = {
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
};

export type BrowserSpeech = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onstart: (() => void) | null;
  onresult: ((event: BrowserResult) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

export function browserSpeech(): (new () => BrowserSpeech) | null {
  if (typeof window === "undefined" || window.isSecureContext === false) return null;
  const w = window as Window & {
    SpeechRecognition?: new () => BrowserSpeech;
    webkitSpeechRecognition?: new () => BrowserSpeech;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** Engines replace their interim suffix; use the complete snapshot instead of appending each event. */
export function browserSpeechText(event: BrowserResult): string {
  return Array.from(event.results, (row) => row?.[0]?.transcript ?? "")
    .join(" ")
    .replace(/\s+/gu, " ")
    .trim();
}
