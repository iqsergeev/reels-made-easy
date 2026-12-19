/** Подсказки следующих действий в чате OKI после готового ролика. */

export type ReadyReelSuggestion =
  | { id: string; kind: "prompt"; label: string; prompt: string }
  | { id: string; kind: "open_mediaplan"; label: string };

function normalizeHook(hookText?: string | null): string {
  if (!hookText) return "";
  const compact = hookText.replace(/\s+/g, " ").trim();
  if (!compact) return "";
  return compact.length > 90 ? `${compact.slice(0, 89).trimEnd()}…` : compact;
}

export function buildReadyReelSuggestions(input: {
  lang: "ru" | "en";
  planned: boolean;
  hookText?: string | null | undefined;
  canOpenMediaPlan?: boolean | undefined;
}): ReadyReelSuggestion[] {
  const hook = normalizeHook(input.hookText);
  if (input.lang === "en") {
    const items: ReadyReelSuggestion[] = [
      {
        id: "caption",
        kind: "prompt",
        label: "Write a caption for the reel",
        prompt: hook
          ? `Write a caption and call to action for this finished reel with the hook: "${hook}"`
          : "Write a caption and call to action for this finished reel",
      },
      {
        id: "alt-hooks",
        kind: "prompt",
        label: "Try another hook",
        prompt: hook
          ? `Suggest 3 alternative hooks for a new version of this reel (current hook: "${hook}")`
          : "Suggest 3 alternative hooks for a new version of this reel",
      },
      input.planned
        ? {
            id: "week-plan",
            kind: "prompt",
            label: "Content plan for the week",
            prompt: "Build a 7-day content plan taking this scheduled reel into account",
          }
        : {
            id: "next-reel",
            kind: "prompt",
            label: "Another reel on this topic",
            prompt: hook
              ? `Suggest an idea and hook for a follow-up reel on this topic: "${hook}"`
              : "Suggest an idea and hook for a follow-up reel on the same topic",
          },
    ];
    if (!input.planned && input.canOpenMediaPlan) {
      items.push({ id: "open-mediaplan", kind: "open_mediaplan", label: "Open media plan" });
    }
    return items;
  }

  const items: ReadyReelSuggestion[] = [
    {
      id: "caption",
      kind: "prompt",
      label: "Написать описание к ролику",
      prompt: hook
        ? `Напиши описание и призыв к действию для готового ролика с хуком: «${hook}»`
        : "Напиши описание и призыв к действию для этого готового ролика",
    },
    {
      id: "alt-hooks",
      kind: "prompt",
      label: "Вариант с другим хуком",
      prompt: hook
        ? `Предложи 3 других хука для нового варианта ролика (сейчас хук: «${hook}»)`
        : "Предложи 3 других хука для нового варианта этого ролика",
    },
    input.planned
      ? {
          id: "week-plan",
          kind: "prompt",
          label: "Контент-план на неделю",
          prompt: "Собери контент-план на неделю с учётом этого ролика в медиаплане",
        }
      : {
          id: "next-reel",
          kind: "prompt",
          label: "Ещё ролик на эту тему",
          prompt: hook
            ? `Предложи идею и хук для следующего ролика в продолжение темы: «${hook}»`
            : "Предложи идею и хук для следующего ролика на эту же тему",
        },
  ];
  if (!input.planned && input.canOpenMediaPlan) {
    items.push({ id: "open-mediaplan", kind: "open_mediaplan", label: "Открыть медиаплан" });
  }
  return items;
}

export function formatReadyReelPlanError(error: string | undefined, lang: "ru" | "en"): string {
  if (error === "full") {
    return lang === "en"
      ? "No free slots left in your media plan. Open the media plan and pick a day manually."
      : "В медиаплане нет свободных слотов. Открой медиаплан и выбери день вручную.";
  }
  return lang === "en"
    ? "Could not add the reel to your media plan. Try again."
    : "Не удалось добавить ролик в медиаплан. Попробуй ещё раз.";
}
