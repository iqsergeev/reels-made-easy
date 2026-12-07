/**
 * Черновой предпросмотр панели голоса OKI. Без входа, закрыт от индекса.
 * Состояния задаются параметрами: ?okiState=listening|speaking|thinking|idle&transcript=1&settings=1&recording=1&scene=chat|unpack
 */
import { useEffect } from "react";
import { useLang } from "@/lib/i18n";
import { createFileRoute } from "@tanstack/react-router";
import { forceOkiVoiceAvailable } from "@/components/cabinet/OkiVoiceControls";
import { OkiVoiceBar } from "@/components/cabinet/OkiVoiceBar";
import { OkiVoicePicker } from "@/components/cabinet/OkiVoicePicker";
import {
  applyOkiVoicePreview,
  resetOkiVoiceSession,
  setOkiVoiceLevel,
  type OkiCallState,
  type OkiVoiceTurn,
} from "@/lib/oki-voice-session";
import { HOME_OG_IMAGE } from "@/lib/page-meta";

const TITLE = "Предпросмотр голоса OKI";

export const Route = createFileRoute("/oki-indicator-preview")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "robots", content: "noindex, nofollow" },
      { name: "theme-color", content: "#0a0a0a" },
      { property: "og:image", content: HOME_OG_IMAGE },
    ],
  }),
  component: PreviewPage,
});

function parseState(raw: string | null): OkiCallState {
  if (raw === "listening" || raw === "speaking" || raw === "thinking" || raw === "idle") return raw;
  return "listening";
}

function demoTurns(recording: boolean): OkiVoiceTurn[] {
  const turns: OkiVoiceTurn[] = [
    {
      id: "u1",
      role: "user",
      text: "Привет, OKI, что мне сделать первым?",
    },
    {
      id: "o1",
      role: "oki",
      text: "Начни с «Цеха»: там я помогу собрать первый ролик под тебя.",
    },
    {
      id: "u2",
      role: "user",
      text: "Хорошо, давай тогда голосом, чтобы было понятно, что записывается.",
    },
  ];
  if (recording) turns.push({ id: "rec", role: "user", text: "", recording: true });
  return turns;
}

function PreviewPage() {
  const { setLang } = useLang();
  useEffect(() => {
    setLang("ru");
  }, [setLang]);
  const search = typeof window === "undefined" ? "" : window.location.search;
  const q = new URLSearchParams(search);
  const state = parseState(q.get("okiState"));
  const transcript = q.get("transcript") === "1";
  const settings = q.get("settings") === "1";
  const recording = q.get("recording") === "1" || state === "listening";
  const scene = q.get("scene") === "unpack" ? "unpack" : "chat";
  const pickerOnly = q.get("picker") === "1";

  useEffect(() => {
    forceOkiVoiceAvailable(true);
    if (pickerOnly) {
      resetOkiVoiceSession();
      return () => resetOkiVoiceSession();
    }
    applyOkiVoicePreview({
      open: true,
      state,
      muted: false,
      transcriptOpen: transcript,
      settingsOpen: settings,
      level: state === "listening" || state === "speaking" ? 0.6 : 0,
      turns: demoTurns(recording && transcript),
    });
    let frame = 0;
    const id = window.setInterval(() => {
      frame += 1;
      if (state === "listening" || state === "speaking") {
        const wave = 0.25 + 0.55 * Math.abs(Math.sin(frame / 4)) + 0.2 * Math.abs(Math.sin(frame / 1.7));
        setOkiVoiceLevel(wave);
      } else {
        setOkiVoiceLevel(0);
      }
    }, 80);
    return () => {
      window.clearInterval(id);
      resetOkiVoiceSession();
    };
  }, [state, transcript, settings, recording, pickerOnly]);

  return (
    <div
      className={pickerOnly ? "min-h-dvh bg-background text-foreground" : "min-h-dvh bg-[#111] text-white"}
      data-testid="oki-indicator-preview"
      data-scene={scene}
    >
      {pickerOnly ? (
        <div className="mx-auto w-full min-w-0 max-w-[720px] px-4 py-8">
          <h1 className="text-[32px] leading-tight">Настройки</h1>
          <section className="mt-7" aria-label="Голос OKI">
            <h2 className="text-[17px]">Голос OKI</h2>
            <div className="mt-4 rounded-lg border border-border bg-card p-4 sm:p-5">
              <OkiVoicePicker />
            </div>
          </section>
        </div>
      ) : (
        <>
          <div className="mx-auto w-full min-w-0 max-w-[680px] px-4 pt-8">
            <p className="text-[13px] text-white/50">{scene === "unpack" ? "Распаковка" : "Чат"}</p>
            <h1 className="mt-1 text-[28px] leading-tight">{scene === "unpack" ? "Распаковка" : "Чат с OKI"}</h1>
            <p className="mt-3 max-w-[36rem] text-[15px] leading-relaxed text-white/70">
              {scene === "unpack"
                ? "OKI задаст несколько вопросов о тебе и твоих клиентах и соберёт твой профиль."
                : "Если захочешь, познакомимся: я задам простые вопросы о тебе и твоих клиентах, а потом напишу хуки и сценарии роликов под тебя."}
            </p>
          </div>
          <OkiVoiceBar />
        </>
      )}
    </div>
  );
}
