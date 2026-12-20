// Подмена серверных функций распаковки: те же формы ответов, в памяти. Только для стенда скриншотов.
import { emptyProfile } from "@/lib/author-unpack";

const QUESTIONS = [
  "Расскажи коротко: кто ты и чем занимаешься? Как рассказал бы другу.",
  "Кто твой идеальный клиент? Опиши одного живого человека.",
  "С какой болью клиенты приходят к тебе в первый раз?",
];
let answers: { topic: string; question: string; answer: string; followup: boolean }[] = [];
let status: "interview" | "review" | "confirmed" = "interview";
let started = false;
let mode: "express" | "full" = "full";
const params = new URLSearchParams(location.search);
const scene = params.get("scene") ?? "start";
if (scene === "unpack-mid") {
  started = true;
  answers = [{ topic: "about", question: QUESTIONS[0]!, answer: "Я фитнес-тренер, семь лет, начал после своей травмы колена.", followup: false }];
}
if (scene === "unpack-review" || scene === "unpack-done") {
  started = true;
  status = scene === "unpack-done" ? "confirmed" : "review";
  answers = QUESTIONS.map((q, i) => ({ topic: `t${i}`, question: q, answer: ["Я фитнес-тренер, семь лет.", "Женщины 30-45 после родов.", "Боятся, что не получится вернуться в форму."][i]!, followup: false }));
}

function profile() {
  const p = emptyProfile();
  p.summary = { text: "Фитнес-тренер, 7 лет. Помогает женщинам 30-45 вернуться в форму после родов без изнурительных диет.", src: [1] };
  p.about = { text: "Начал после своей травмы колена и знает, как заниматься безопасно.", src: [1] };
  p.client = { text: "Женщины 30-45 после родов.", src: [2] };
  p.pains = [{ text: "Боятся, что не получится вернуться в форму.", src: [3] }];
  return p;
}
function state(): any {
  const idx = answers.length;
  const current = status === "interview" && idx < QUESTIONS.length && started ? { topic: `t${idx}`, text: QUESTIONS[idx]!, followup: false } : null;
  return {
    ok: true, available: true, started, stage: "quick", mode, draft: false, expressLimit: 6, canFull: true,
    status, current, progress: { done: idx, total: QUESTIONS.length }, history: answers,
    profile: status === "interview" ? null : profile(), confirmed: status === "confirmed",
    needsProfile: started && status === "interview" && !current && answers.length > 0,
    deepLeft: 0, scenarios: [], firstScenario: 0, scenariosAt: null, kit: null, backings: 0,
  };
}
const wait = (ms = 500) => new Promise((r) => setTimeout(r, ms));
export const getAuthorUnpack = async () => state();
export const startAuthorUnpack = async ({ data }: any) => {
  started = true;
  if (data?.mode) mode = data.mode;
  return state();
};
export const answerAuthorUnpack = async ({ data }: any) => {
  await wait(600);
  answers = [...answers, { topic: `t${answers.length}`, question: QUESTIONS[answers.length]!, answer: data.skip ? "(пропущено)" : data.answer, followup: false }];
  return state();
};
export const buildAuthorProfile = async () => {
  await wait(800);
  status = "review";
  return state();
};
export const confirmAuthorProfile = async () => {
  status = "confirmed";
  return state();
};
export const continueToFullUnpack = async () => state();
export const generateAuthorKit = async () => state();
export const startDeepUnpack = async () => state();
export const restartAuthorUnpack = async () => state();
export const getAuthorUnpackBrief = async () => ({ show: true, started, userId: "demo" });

// Этот стенд не сохраняет память.
export const getMemoryPortrait = async () => ({ ok: false as const, error: "fixture" });
export const saveMemoryPortrait = async () => getMemoryPortrait();
export const saveHookReaction = async () => ({ ok: true });
