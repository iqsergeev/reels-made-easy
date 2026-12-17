import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { optionalCodeWord } from "@/lib/hook-text";
import { SCENARIO_CAPTION_MAX } from "@/lib/scenario-reels";
import { useServerFn } from "@tanstack/react-start";
import { listKeywordBots } from "@/lib/keyword-bots.functions";
import { normalizeKeyword, type KeywordBot } from "@/lib/keyword-bots";

export function NativeCaptionAction({
  accountId,
  caption,
  lang,
  username,
  disabled,
  onChange,
}: {
  accountId: string;
  caption: string;
  lang: "ru" | "en";
  username: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const en = lang === "en";
  const [mode, setMode] = useState<"mention" | "keyword" | "direct" | null>(null);
  const [handle, setHandle] = useState(username.replace(/^@/, ""));
  const [word, setWord] = useState("");
  const key = optionalCodeWord(word);
  const load = useServerFn(listKeywordBots);
  const [rules, setRules] = useState<KeywordBot[]>([]);
  const [gift, setGift] = useState("");
  const [selected, setSelected] = useState("");
  const rule = rules.find((r) => r.id === selected);
  const covered =
    !!key &&
    rules.some(
      (r) =>
        r.postsScope === "all" &&
        r.liveKeywords.some((w) => normalizeKeyword(w) === normalizeKeyword(key)),
    );
  async function fetchRules() {
    if (!accountId) return;
    try {
      const result = await load();
      setRules(
        result.ok
          ? result.bots.filter(
              (r) =>
                r.accountId === accountId &&
                r.platform === "instagram" &&
                r.isActive &&
                r.synced &&
                !r.syncError,
            )
          : [],
      );
    } catch {
      setRules([]);
    }
  }
  // Only replace an ending in our own format. Everything else remains user text.
  const body = caption.replace(
    /\n\n(?:Отправь этот пост мне в Директ и забирай [^\n]+|DM me this post to get [^\n]+|@[\p{L}\p{N}_.-]+|Напиши «[^»\n]+» в комментариях\.|Comment “[^”\n]+” below\.)$/u,
    "",
  );
  const ending =
    mode === "direct"
      ? (en ? "DM me this post to get " : "Отправь этот пост мне в Директ и забирай ") +
        gift.trim().replace(/[.!?]+$/, "") +
        "."
      : mode === "mention"
        ? "@" + handle
        : en
          ? "Comment “" + key + "” below."
          : "Напиши «" + key + "» в комментариях.";
  const next = body.trimEnd() + "\n\n" + ending;
  const fits = next.length <= SCENARIO_CAPTION_MAX;
  return (
    <details
      onToggle={(e) => {
        if (e.currentTarget.open) void fetchRules();
      }}
      className="rounded-xl border p-3 text-sm"
    >
      <summary className="cursor-pointer font-medium">
        {en ? "Call to action" : "Призыв в описании"}
      </summary>
      <fieldset disabled={disabled} className="mt-2 grid gap-2">
        <div className="flex flex-wrap gap-1">
          <Button
            size="sm"
            type="button"
            variant="outline"
            onClick={() => {
              setMode(null);
              onChange(body);
            }}
          >
            {en ? "No CTA" : "Без призыва"}
          </Button>
          <Button
            size="sm"
            type="button"
            variant="outline"
            aria-pressed={mode === "mention"}
            onClick={() => setMode("mention")}
          >
            {en ? "Mention profile" : "Упомянуть профиль"}
          </Button>
          <Button
            size="sm"
            type="button"
            variant="outline"
            aria-pressed={mode === "keyword"}
            onClick={() => setMode("keyword")}
          >
            {en ? "Keyword" : "Кодовое слово"}
          </Button>
          <Button
            size="sm"
            type="button"
            variant="outline"
            aria-pressed={mode === "direct"}
            onClick={() => setMode("direct")}
          >
            {en ? "Share by DM" : "В Директ"}
          </Button>
        </div>
        {(mode === "direct" || mode === "keyword") && rules.length > 0 && (
          <>
            <select
              className="w-full min-w-0 rounded-md border bg-background p-2"
              aria-label={en ? "Keyword rule" : "Правило кодовых слов"}
              value={selected}
              onChange={(e) => {
                const r = rules.find((item) => item.id === e.target.value);
                setSelected(e.target.value);
                setWord(r?.liveKeywords[0] ?? "");
                setGift(r?.linkTitle ?? "");
              }}
            >
              <option value="">{en ? "Enter manually" : "Указать вручную"}</option>
              {rules.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
            {rule && <p className="break-all text-xs">{rule.linkUrl || rule.dmText}</p>}
          </>
        )}
        {mode === "direct" && (
          <>
            <Input
              aria-label={en ? "What to send" : "Что получит зритель"}
              placeholder={en ? "a link to my course" : "ссылку на мой курс"}
              maxLength={120}
              value={gift}
              onChange={(e) => setGift(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              {en
                ? "Send the material manually. Sharing a post does not trigger a keyword."
                : "Отправь материал вручную. Пересылка поста сама по себе не запускает кодовое слово."}
            </p>
          </>
        )}
        {mode === "mention" && (
          <Input
            aria-label={en ? "Profile" : "Ник профиля"}
            maxLength={64}
            placeholder="@profile"
            value={handle}
            onChange={(e) => setHandle(e.target.value.replace(/[^\p{L}\p{N}_.-]/gu, ""))}
          />
        )}
        {mode === "keyword" && (
          <>
            <Input
              aria-label={en ? "Keyword" : "Кодовое слово"}
              maxLength={30}
              value={word}
              onChange={(e) => setWord(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              {covered
                ? en
                  ? "A bot recognizes this word. Check the reply for this profile."
                  : "Бот знает это слово. Проверь ответ для нужного профиля."
                : en
                  ? "Automatic replies are not confirmed."
                  : "Автоответ не подтверждён. Ответь на комментарий вручную."}
            </p>
          </>
        )}
        {mode && (
          <>
            {!fits && <p role="alert">{en ? "Shorten the caption" : "Сократи описание"}</p>}
            <Button
              type="button"
              disabled={
                !fits ||
                !body.trim() ||
                !(mode === "direct"
                  ? /[\p{L}\p{N}]/u.test(gift)
                  : mode === "mention"
                    ? handle
                    : key)
              }
              onClick={() => {
                onChange(next);
                setMode(null);
              }}
            >
              {en ? "Apply to caption" : "Вставить в описание"}
            </Button>
          </>
        )}
      </fieldset>
    </details>
  );
}
