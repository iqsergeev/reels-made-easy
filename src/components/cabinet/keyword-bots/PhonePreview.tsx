import { Heart, Send } from "lucide-react";
import { useT } from "@/lib/cabinet-i18n";
import { cleanReplies, REMINDER_DELAY_MINUTES, type KeywordBotDraft } from "@/lib/keyword-bots";

function Bubble({ me, children }: { me?: boolean; children: React.ReactNode }) {
  return (
    <div className={me ? "flex justify-end" : "flex justify-start"}>
      <div
        className={
          me
            ? "max-w-[85%] break-words rounded-2xl rounded-br-md bg-violet-600 px-3 py-2 text-[13px] text-white"
            : "max-w-[85%] break-words rounded-2xl rounded-bl-md bg-neutral-800 px-3 py-2 text-[13px] text-neutral-100"
        }
      >
        {children}
      </div>
    </div>
  );
}

function LinkButton({ label }: { label: string }) {
  return (
    <div className="mt-2 rounded-lg bg-neutral-700 px-3 py-1.5 text-center text-[12px] font-semibold text-white">
      {label}
    </div>
  );
}

/** Живое превью: комментарий, ответ в комментариях и цепочка в директе. Телефон всегда тёмный. */
export function PhonePreview({
  draft,
  workshopWords,
}: {
  draft: KeywordBotDraft;
  workshopWords: string[];
}) {
  const t = useT().keywordBots;
  const word = draft.matchAny
    ? ""
    : (draft.keywords[0] ?? (draft.useWorkshopWords ? workshopWords[0] : "") ?? "");
  const userText = word || "🔥";
  const reply = cleanReplies(draft.commentReplies)[0];
  const handle = draft.accountUsername || "account";
  return (
    <div
      className="mx-auto w-full max-w-[280px] rounded-[2.2rem] border-4 border-neutral-800 bg-neutral-950 p-3 text-neutral-100 shadow-xl"
      data-testid="keyword-phone-preview"
      aria-label={t.previewTitle}
    >
      <div className="mx-auto mb-3 h-1.5 w-16 rounded-full bg-neutral-800" />
      {draft.trigger === "comment" ? (
        <div className="rounded-xl bg-neutral-900 p-2.5 text-[12px]">
          <div className="flex items-start gap-2">
            <span className="h-6 w-6 shrink-0 rounded-full bg-neutral-700" />
            <div className="min-w-0 flex-1">
              <span className="font-semibold">{t.previewUser}</span>{" "}
              <span className="break-words">{userText}</span>
            </div>
            <Heart className="h-3.5 w-3.5 shrink-0 text-neutral-500" aria-hidden="true" />
          </div>
          {reply && (
            <div className="ml-8 mt-2 flex items-start gap-2">
              <span className="h-5 w-5 shrink-0 rounded-full bg-neutral-600" />
              <div className="min-w-0 break-words">
                <span className="font-semibold">{handle}</span>{" "}
                <span className="text-neutral-300">
                  @{t.previewUser} {reply}
                </span>
              </div>
            </div>
          )}
        </div>
      ) : null}
      <div className="mt-3 rounded-xl bg-neutral-900 p-2.5">
        <div className="mb-2 truncate text-center text-[11px] text-neutral-400">{handle}</div>
        <div className="flex flex-col gap-2">
          {draft.trigger === "dm" && <Bubble me>{userText}</Bubble>}
          {draft.checkFollow && draft.platform === "instagram" && (
            <>
              <Bubble>
                {draft.followText || "…"}
                <LinkButton label={t.previewFollowBtn} />
              </Bubble>
              <Bubble me>{t.previewFollowBtn}</Bubble>
            </>
          )}
          <Bubble>
            {draft.dmText || "…"}
            <LinkButton label={draft.linkTitle || "…"} />
          </Bubble>
          {draft.reminderEnabled && (
            <>
              <div className="text-center text-[10px] text-neutral-500">
                {t.delayLabel(REMINDER_DELAY_MINUTES)}
              </div>
              <Bubble>
                {draft.reminderText || "…"}
                <LinkButton label={draft.linkTitle || "…"} />
              </Bubble>
            </>
          )}
          {draft.extraEnabled && (
            <>
              <div className="text-center text-[10px] text-neutral-500">
                {t.delayLabel(draft.extraDelayMinutes)}
              </div>
              <Bubble>{draft.extraText || "…"}</Bubble>
            </>
          )}
        </div>
        <div className="mt-3 flex items-center gap-2 rounded-full bg-neutral-800 px-3 py-1.5 text-[11px] text-neutral-500">
          <span className="flex-1">…</span>
          <Send className="h-3.5 w-3.5" aria-hidden="true" />
        </div>
      </div>
    </div>
  );
}
