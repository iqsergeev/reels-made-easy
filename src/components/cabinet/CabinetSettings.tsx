import { Lead } from "./ChoiceChip";
import { AccountSettings } from "./AccountSettings";
import { LanguageSettings } from "./LanguageSettings";
import { PostingSlotsSettings } from "./PostingSlotsSettings";
import { useT } from "@/lib/cabinet-i18n";
import type { SlotTimes } from "@/lib/calendar-slots";

/** «Настройки» — язык, время публикации и аккаунт: почта, пароль, документы. Ниша живёт во вкладке «Студия». */
export function CabinetSettings({
  passwordReset = false,
  postingSlots,
  postingSlotsEditable,
  onPostingSlotsSaved,
}: {
  passwordReset?: boolean;
  postingSlots: SlotTimes;
  postingSlotsEditable: boolean;
  onPostingSlotsSaved: (slots: string[]) => void;
}) {
  const t = useT();
  return (
    <>
      <h1 className="text-[32px] leading-tight">{t.settings.title}</h1>
      <Lead>{t.settings.lead}</Lead>

      <LanguageSettings />
      <PostingSlotsSettings slots={postingSlots} editable={postingSlotsEditable} onSaved={onPostingSlotsSaved} />
      <AccountSettings passwordReset={passwordReset} />
    </>
  );
}
